"use client";

import { MAX_PRODUCT_IMAGES } from "@repo/shared";
import { useState } from "react";
import { signImageUpload } from "../../app/admin/products/actions";
import { cloudinaryThumb } from "../../lib/format";
import styles from "./ProductForm.module.css";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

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
  const [message, setMessage] = useState<string | null>(null);

  async function onFiles(list: FileList | null): Promise<void> {
    if (!list || list.length === 0) return;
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

  function move(index: number, delta: -1 | 1): void {
    const next = [...value];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  }

  return (
    <div>
      <div className={styles.images}>
        {value.map((publicId, i) => {
          const thumb = cloudinaryThumb(publicId, 240);
          return (
            <div key={publicId} className={styles.image}>
              {thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb} alt={`Product image ${i + 1}`} width={120} height={120} />
              ) : (
                <div className={styles.imageEmpty}>{publicId}</div>
              )}
              <div>{i === 0 ? "Main image" : `Image ${i + 1}`}</div>
              <div className={styles.imageActions}>
                <button type="button" className={styles.small} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move image ${i + 1} earlier`}>
                  ←
                </button>
                <button type="button" className={styles.small} onClick={() => onChange(value.filter((id) => id !== publicId))}>
                  Remove
                </button>
                <button type="button" className={styles.small} disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label={`Move image ${i + 1} later`}>
                  →
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {value.length < MAX_PRODUCT_IMAGES && (
        <input
          type="file"
          accept={ALLOWED_TYPES.join(",")}
          multiple
          disabled={busy}
          aria-label="Add images"
          onChange={(e) => {
            void onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      )}
      {busy && <p className={styles.hint}>Uploading…</p>}
      {message && <p className={styles.error}>{message}</p>}
      {error && <p className={styles.error}>{error}</p>}
      <p className={styles.hint}>
        The first image is the main one. Removing an image only detaches it from this product.
      </p>
    </div>
  );
}