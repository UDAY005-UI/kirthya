"use client";

import { MAX_PRODUCT_IMAGES } from "@repo/shared";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState, type DragEvent } from "react";
import { signImageUpload } from "../../app/admin/products/actions";
import { cloudinaryImage, cloudinaryThumb } from "../../lib/format";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

const smallButton =
  "cursor-pointer rounded-full border border-black/10 bg-white px-2.5 py-1 text-xs text-black transition-colors hover:border-black disabled:cursor-default disabled:opacity-30";
const errorCls = "text-sm text-red-800";

interface Props {
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}

async function uploadOne(file: File): Promise<string> {
  const signedResult = await signImageUpload();
  if (!signedResult.ok) throw new Error(signedResult.error);
  const { signed } = signedResult;

  const form = new FormData();
  for (const [key, val] of Object.entries(signed.fields)) form.append(key, String(val));
  form.append("file", file);

  const res = await fetch(signed.uploadUrl, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Upload of ${file.name} failed`);
  return signed.publicId;
}

export default function ImageUploader({ value, onChange, error }: Props) {
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const previewSrc = preview ? cloudinaryImage(preview, 1200) : null;
  const full = value.length >= MAX_PRODUCT_IMAGES;

  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreview(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [preview]);

  async function onFiles(list: FileList | null): Promise<void> {
    if (!list || list.length === 0 || busy) return;
    setMessage(null);

    const room = MAX_PRODUCT_IMAGES - value.length;
    const problems: string[] = [];
    const accepted: File[] = [];
    for (const file of Array.from(list)) {
      if (!ALLOWED_TYPES.includes(file.type)) problems.push(`${file.name}: use JPG, PNG or WebP`);
      else if (file.size > MAX_BYTES) problems.push(`${file.name}: larger than 10 MB`);
      else accepted.push(file);
    }
    if (accepted.length > room) problems.push(`Only ${MAX_PRODUCT_IMAGES} images are allowed per product`);

    setBusy(true);
    const uploaded: string[] = [];
    for (const file of accepted.slice(0, Math.max(room, 0))) {
      try {
        uploaded.push(await uploadOne(file));
      } catch (err) {
        problems.push((err as Error).message);
      }
    }
    setBusy(false);

    if (uploaded.length > 0) onChange([...value, ...uploaded]);
    if (problems.length > 0) setMessage(problems.join(". "));
  }

  function onDrop(e: DragEvent<HTMLLabelElement>): void {
    e.preventDefault();
    setDragging(false);
    void onFiles(e.dataTransfer.files);
  }

  function move(index: number, delta: -1 | 1): void {
    const next = [...value];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="flex flex-col gap-[16px] md:flex-row md:items-stretch">
        {!full && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex min-h-[160px] w-full shrink-0 cursor-pointer flex-col items-center justify-center gap-[10px] rounded-2xl border border-dashed p-[16px] text-center transition-colors focus-within:border-black md:w-[220px] ${
              dragging ? "border-black bg-black/5" : "border-black/25 hover:border-black"
            } ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            <span className="rounded-full bg-black px-[26px] py-2 text-sm font-semibold text-white">{busy ? "Uploading…" : "Add images"}</span>
            <span className="text-sm text-black/60">Click or drop here</span>
            <span className="text-sm text-black/60">
              {value.length} of {MAX_PRODUCT_IMAGES}
            </span>
            <input
              type="file"
              accept={ALLOWED_TYPES.join(",")}
              multiple
              disabled={busy}
              className="sr-only"
              aria-label="Add images"
              onChange={(e) => {
                void onFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}

        <div className="flex min-h-[160px] min-w-0 flex-1 rounded-2xl border border-black/10 p-[16px]">
          {value.length === 0 ? (
            <p className="m-auto text-center text-sm text-black/60">Your image previews will appear here.</p>
          ) : (
            <ul className="m-0 flex list-none flex-wrap content-start gap-[16px] p-0">
              {value.map((publicId, i) => {
                const thumb = cloudinaryThumb(publicId, 480);
                return (
                  <motion.li key={publicId} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex w-[140px] flex-col gap-2">
                    <button type="button" onClick={() => setPreview(publicId)} className="aspect-[3/4] w-full cursor-zoom-in overflow-hidden rounded-2xl border border-black/10 bg-black/5 p-0" aria-label={`Preview image ${i + 1}`}>
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumb} alt={`Product image ${i + 1}`} className="size-full object-cover" />
                      ) : (
                        <span className="block break-all p-2 text-sm">{publicId}</span>
                      )}
                    </button>
                    <span className="text-center text-sm">{i === 0 ? "Main image" : `Image ${i + 1}`}</span>
                    <div className="flex justify-center gap-1">
                      <button type="button" className={smallButton} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move image ${i + 1} earlier`}>
                        ←
                      </button>
                      <button type="button" className={smallButton} onClick={() => onChange(value.filter((id) => id !== publicId))}>
                        Remove
                      </button>
                      <button type="button" className={smallButton} disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label={`Move image ${i + 1} later`}>
                        →
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {message && <p className={errorCls}>{message}</p>}
      {error && <p className={errorCls}>{error}</p>}
      <p className="text-sm text-black/60">The first image is the main one. Removing an image only detaches it from this product.</p>

      <AnimatePresence>
        {previewSrc && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            className="fixed inset-0 z-[80] flex cursor-zoom-out items-center justify-center bg-black/80 p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreview(null)}
          >
            <motion.img
              src={previewSrc}
              alt="Full size preview"
              className="max-h-full max-w-full rounded-2xl object-contain"
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
            />
            <button type="button" className={`${smallButton} absolute right-6 top-6`} onClick={() => setPreview(null)}>
              Close
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}