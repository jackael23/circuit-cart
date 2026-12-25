"use client";
import { useRef, useState, useTransition } from "react";
import { removeProductImage, reorderProductImages, uploadProductImage } from "@/app/actions/admin";

const MAX_BYTES = 2 * 1024 * 1024; // same limit as the server
const MAX_PHOTOS = 8;

export function ProductPhotos({ productId, name, images }: { productId: string; name: string; images: string[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(work: () => Promise<{ ok: boolean; message?: string }>, done: string) {
    setNote(null);
    startTransition(async () => {
      try {
        const res = await work();
        setNote({ ok: res.ok, text: res.message ?? done });
      } catch {
        setNote({ ok: false, text: "That did not go through. Please try again." });
      }
    });
  }

  function upload(file: File | undefined) {
    if (input.current) input.current.value = ""; // so the same file can be picked again
    if (!file) return;
    if (file.size > MAX_BYTES) return setNote({ ok: false, text: "Photo is too big (max 2 MB)." });
    const data = new FormData();
    data.set("image", file);
    run(() => uploadProductImage(productId, null, data), "Photo uploaded.");
  }

  return (
    <section aria-labelledby="photos" className="rounded-3xl bg-card p-5 ring-1 ring-line">
      <h2 id="photos" className="font-display text-lg font-semibold">
        Photos
      </h2>
      {images.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No photos yet. The shop shows the category icon until you add one.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {images.map((url, i) => (
            <li key={url} className="text-sm">
              <div className="aspect-square overflow-hidden rounded-2xl bg-white ring-1 ring-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- small file from our own storage bucket */}
                <img src={url} alt={`${name}, photo ${i + 1}`} className="h-full w-full object-contain" />
              </div>
              <div className="mt-1.5 flex justify-between gap-2">
                {i === 0 ? (
                  <span className="font-medium">Main photo</span>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => reorderProductImages(productId, [url, ...images.filter((u) => u !== url)]), "Main photo changed.")}
                    className="underline disabled:opacity-50"
                  >
                    Make main
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={() => run(() => removeProductImage(productId, url), "Photo removed.")}
                  className="text-muted underline hover:text-sale disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {images.length < MAX_PHOTOS && (
        <label className="mt-4 flex h-11 cursor-pointer items-center justify-center rounded-full bg-paper text-sm font-medium ring-1 ring-line focus-within:ring-ink hover:ring-ink">
          {pending ? "Please wait…" : "Add photo"}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={pending}
            onChange={(e) => upload(e.target.files?.[0])}
            className="sr-only"
          />
        </label>
      )}
      <p className="mt-2 text-xs text-muted">JPEG, PNG or WebP, up to 2 MB each, {MAX_PHOTOS} photos at most.</p>
      {note && (
        <p role={note.ok ? "status" : "alert"} className={`mt-3 text-sm font-medium ${note.ok ? "" : "text-sale"}`}>
          {note.text}
        </p>
      )}
    </section>
  );
}
