/**
 * Admin: products (create, edit, hide/show, delete) and product images.
 * Called by the server actions in src/app/actions/admin.ts. Free of Next.js so it can be tested.
 */
import { randomUUID } from 'node:crypto';
import type { AdminDeps } from './run';
import { logOf, runAdmin } from './run';
import type { ProductRow } from './repo';
import { AdminError, type ActionResult } from './types';
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PRODUCT,
  detectImageType,
  imagePathFromUrl,
  isUuid,
  parseProductInput,
} from './validate';

type Raw = FormData | Record<string, unknown>;

function needProductId(id: unknown): string {
  if (!isUuid(id)) throw new AdminError('not_found', 'Product not found.');
  return id.toLowerCase();
}

async function loadProduct(deps: AdminDeps, id: string): Promise<ProductRow> {
  const product = await deps.repo.getProduct(id);
  if (!product) throw new AdminError('not_found', 'Product not found.');
  return product;
}

const CONFLICT = 'This product was changed by someone else. Refresh the page and try again.';

export function createProductCore(deps: AdminDeps, raw: Raw): Promise<ActionResult<ProductRow>> {
  return runAdmin(deps, async () => {
    const input = parseProductInput(raw);
    const product = await deps.repo.insertProduct(input);
    deps.revalidate?.('catalog');
    return { data: product, message: 'Product created.' };
  });
}

/**
 * Saves the edit form. Pass `expectedUpdatedAt` (the product's updated_at when the form was
 * opened, e.g. a hidden field) so two admins do not overwrite each other's changes.
 */
export function updateProductCore(
  deps: AdminDeps,
  productId: unknown,
  raw: Raw,
  expectedUpdatedAt?: string,
): Promise<ActionResult<ProductRow>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    const input = parseProductInput(raw);
    const product = await deps.repo.updateProduct(id, input, expectedUpdatedAt || undefined);
    if (!product) {
      const exists = await deps.repo.getProduct(id);
      throw exists ? new AdminError('conflict', CONFLICT) : new AdminError('not_found', 'Product not found.');
    }
    deps.revalidate?.('catalog');
    return { data: product, message: 'Product saved.' };
  });
}

/** Hide from / show in the shop. Hiding is the safe way to "remove" a product that was ordered. */
export function setProductActiveCore(deps: AdminDeps, productId: unknown, active: unknown): Promise<ActionResult<ProductRow>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    if (typeof active !== 'boolean') throw new AdminError('invalid_input', 'Active must be true or false.');
    const product = await deps.repo.updateProduct(id, { is_active: active });
    if (!product) throw new AdminError('not_found', 'Product not found.');
    deps.revalidate?.('catalog');
    return { data: product, message: active ? 'Product is visible in the shop.' : 'Product is hidden from the shop.' };
  });
}

/**
 * Deletes a product that was never ordered, with its image files.
 * A product with orders is refused (code has_orders): hide it instead, so order history stays whole.
 */
export function deleteProductCore(deps: AdminDeps, productId: unknown): Promise<ActionResult<{ id: string }>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    const product = await loadProduct(deps, id);
    if (await deps.repo.productHasOrders(id)) {
      throw new AdminError('has_orders', 'This product has orders, so it cannot be deleted. Hide it instead (turn off "Active").');
    }
    if (!(await deps.repo.deleteProduct(id))) throw new AdminError('not_found', 'Product not found.');

    const base = deps.repo.storageBaseUrl();
    const paths = product.images.map((url) => imagePathFromUrl(url, id, base)).filter((p): p is string => p !== null);
    // The product is already gone; a leftover file is harmless, so only log it.
    await deps.repo.removeImages(paths).catch((e) => logOf(deps)('image cleanup after delete failed', e));

    deps.revalidate?.('catalog');
    return { data: { id }, message: 'Product deleted.' };
  });
}

/** The file part of a form, as sent by <input type="file" name="image">. */
export type UploadFile = Pick<Blob, 'size' | 'arrayBuffer'>;

/**
 * Uploads one image (JPEG, PNG or WebP, max 2 MB) and adds it to the end of the product's images.
 * The type is read from the file's bytes; the file name and browser type are ignored.
 */
export function uploadProductImageCore(
  deps: AdminDeps,
  productId: unknown,
  file: unknown,
): Promise<ActionResult<{ url: string; images: string[] }>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    const blob = file as UploadFile | null;
    if (!blob || typeof blob.size !== 'number' || typeof blob.arrayBuffer !== 'function' || blob.size === 0) {
      throw new AdminError('invalid_image', 'Choose an image file.');
    }
    if (blob.size > MAX_IMAGE_BYTES) throw new AdminError('invalid_image', 'Image is too big (max 2 MB).');

    const product = await loadProduct(deps, id);
    if (product.images.length >= MAX_IMAGES_PER_PRODUCT) {
      throw new AdminError('too_many_images', `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images. Remove one first.`);
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type) throw new AdminError('invalid_image', 'Only JPEG, PNG or WebP images are allowed.');

    const path = `${id}/${(deps.newId ?? randomUUID)()}.${type.ext}`;
    await deps.repo.uploadImage(path, bytes, type.mime);
    const url = deps.repo.publicImageUrl(path);

    const updated = await deps.repo.updateProduct(id, { images: [...product.images, url] }, product.updated_at);
    if (!updated) {
      await deps.repo.removeImages([path]).catch((e) => logOf(deps)('cleanup of unused upload failed', e));
      throw new AdminError('conflict', CONFLICT);
    }
    deps.revalidate?.('catalog');
    return { data: { url, images: updated.images }, message: 'Image uploaded.' };
  });
}

/** Removes one image from the product and deletes the file. */
export function removeProductImageCore(
  deps: AdminDeps,
  productId: unknown,
  url: unknown,
): Promise<ActionResult<{ images: string[] }>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    const product = await loadProduct(deps, id);
    if (typeof url !== 'string' || !product.images.includes(url)) throw new AdminError('not_found', 'Image not found on this product.');

    const updated = await deps.repo.updateProduct(id, { images: product.images.filter((u) => u !== url) }, product.updated_at);
    if (!updated) throw new AdminError('conflict', CONFLICT);

    // Only delete files that are ours (this product's folder in our bucket).
    const path = imagePathFromUrl(url, id, deps.repo.storageBaseUrl());
    if (path) await deps.repo.removeImages([path]).catch((e) => logOf(deps)('image file delete failed', e));

    deps.revalidate?.('catalog');
    return { data: { images: updated.images }, message: 'Image removed.' };
  });
}

/** New order of the same images (first one = main photo). Must be the same set, only reordered. */
export function reorderProductImagesCore(
  deps: AdminDeps,
  productId: unknown,
  urls: unknown,
): Promise<ActionResult<{ images: string[] }>> {
  return runAdmin(deps, async () => {
    const id = needProductId(productId);
    const product = await loadProduct(deps, id);
    const list = Array.isArray(urls) && urls.every((u) => typeof u === 'string') ? (urls as string[]) : null;
    const same =
      list !== null &&
      list.length === product.images.length &&
      new Set(list).size === list.length &&
      list.every((u) => product.images.includes(u));
    if (!same) throw new AdminError('invalid_input', 'The image list does not match this product. Refresh and try again.');

    const updated = await deps.repo.updateProduct(id, { images: list }, product.updated_at);
    if (!updated) throw new AdminError('conflict', CONFLICT);
    deps.revalidate?.('catalog');
    return { data: { images: updated.images } };
  });
}
