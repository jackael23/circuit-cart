'use server';
/**
 * Admin server actions (M5). EVERY action checks the admin role on the server first
 * (src/lib/admin/run.ts), because a server action can be called directly without opening
 * /admin. They use the signed-in user's Supabase client, so RLS is a second wall.
 *
 * All return ActionResult: { ok: true, data, message? } | { ok: false, code, message, fieldErrors? }
 *
 * Mira (UI) examples:
 *
 *   // New product form (Client Component)
 *   const [state, formAction, pending] = useActionState(createProduct, null);
 *   <form action={formAction}> name, slug?, brand, description, price, compareAt?, stock,
 *                              categoryId, specs ("Label: value" lines), isActive, isFeatured
 *   state?.ok === false → state.fieldErrors?.price, state.message
 *
 *   // Edit form: bind the id, send updatedAt as a hidden field
 *   const save = updateProduct.bind(null, product.id);
 *   const [state, formAction] = useActionState(save, null);
 *   <input type="hidden" name="updatedAt" value={product.updated_at} />
 *
 *   // Image upload: <input type="file" name="image" accept="image/jpeg,image/png,image/webp">
 *   const upload = uploadProductImage.bind(null, product.id);
 *   const [state, uploadAction] = useActionState(upload, null);
 *
 *   await setProductActive(id, false);            // hide from shop
 *   await deleteProduct(id);                       // code 'has_orders' → suggest hiding
 *   await removeProductImage(id, url);
 *   await reorderProductImages(id, urls);          // first = main photo
 *   await updateOrderStatus(order.id, order.status, 'shipped');   // use nextStatuses(order.status) for the menu
 */
import { createAdminDeps } from '../../lib/admin/server';
import {
  createProductCore,
  deleteProductCore,
  removeProductImageCore,
  reorderProductImagesCore,
  setProductActiveCore,
  updateProductCore,
  uploadProductImageCore,
} from '../../lib/admin/products';
import { updateOrderStatusCore } from '../../lib/admin/orders';
import type { ActionResult } from '../../lib/admin/types';
import type { ProductRow } from '../../lib/admin/repo';
import type { OrderStatus } from '../../types/db';

type FormState = ActionResult<unknown> | null;

export async function createProduct(_prev: FormState, formData: FormData): Promise<ActionResult<ProductRow>> {
  return createProductCore(await createAdminDeps(), formData);
}

export async function updateProduct(
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<ActionResult<ProductRow>> {
  const updatedAt = formData.get('updatedAt');
  return updateProductCore(await createAdminDeps(), productId, formData, typeof updatedAt === 'string' ? updatedAt : undefined);
}

export async function setProductActive(productId: string, active: boolean): Promise<ActionResult<ProductRow>> {
  return setProductActiveCore(await createAdminDeps(), productId, active);
}

export async function deleteProduct(productId: string): Promise<ActionResult<{ id: string }>> {
  return deleteProductCore(await createAdminDeps(), productId);
}

export async function uploadProductImage(
  productId: string,
  _prev: FormState,
  formData: FormData,
): Promise<ActionResult<{ url: string; images: string[] }>> {
  return uploadProductImageCore(await createAdminDeps(), productId, formData.get('image'));
}

export async function removeProductImage(productId: string, url: string): Promise<ActionResult<{ images: string[] }>> {
  return removeProductImageCore(await createAdminDeps(), productId, url);
}

export async function reorderProductImages(productId: string, urls: string[]): Promise<ActionResult<{ images: string[] }>> {
  return reorderProductImagesCore(await createAdminDeps(), productId, urls);
}

export async function updateOrderStatus(
  orderId: string,
  from: OrderStatus,
  to: OrderStatus,
): Promise<ActionResult<{ id: string; status: OrderStatus }>> {
  return updateOrderStatusCore(await createAdminDeps(), orderId, from, to);
}
