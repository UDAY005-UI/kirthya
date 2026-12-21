"use client";

import { useAuth } from "@clerk/nextjs";
import { MAX_CUSTOMIZATION_IMAGES } from "@repo/shared";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { cloudinaryImage } from "../../lib/format";
import { useApi } from "../../lib/queries";
import type { SignedUpload } from "../../lib/types";
import styles from "../customization/customization.module.css";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const MIN_NOTES = 10;
const MAX_NOTES = 2000;

interface Props {
  productId: string;
  productName: string;
}

async function uploadReferenceImage(api: ReturnType<typeof useApi>, file: File): Promise<string> {
  const signed = await api<SignedUpload>("/customizations/media/sign", { method: "POST" });

  const form = new FormData();
  for (const [key, value] of Object.entries(signed.fields)) form.append(key, String(value));
  form.append("file", file);

  const res = await fetch(signed.uploadUrl, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Upload of ${file.name} failed`);
  return signed.publicId;
}

export default function CustomizationForm({ productId, productName }: Props) {
  const { isLoaded, isSignedIn } = useAuth();
  const api = useApi();
  const pathname = usePathname();

  const [notes, setNotes] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onFiles(list: FileList | null): Promise<void> {
    if (!list || list.length === 0) return;
    setError(null);

    const room = MAX_CUSTOMIZATION_IMAGES - images.length;
    const problems: string[] = [];
    const accepted: File[] = [];
    for (const file of Array.from(list)) {
      if (!ALLOWED_TYPES.includes(file.type)) problems.push(`${file.name}: use JPG, PNG or WebP`);
      else if (file.size > MAX_BYTES) problems.push(`${file.name}: larger than 10 MB`);
      else accepted.push(file);
    }
    if (accepted.length > room) problems.push(`You can add up to ${MAX_CUSTOMIZATION_IMAGES} images`);

    setUploading(true);
    const uploaded: string[] = [];
    for (const file of accepted.slice(0, Math.max(room, 0))) {
      try {
        uploaded.push(await uploadReferenceImage(api, file));
      } catch (err) {
        problems.push(err instanceof ApiError || err instanceof Error ? err.message : `Upload of ${file.name} failed`);
      }
    }
    setUploading(false);

    if (uploaded.length > 0) setImages((current) => [...current, ...uploaded]);
    if (problems.length > 0) setError(problems.join(". "));
  }

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);

    const text = notes.trim();
    if (text.length < MIN_NOTES) return setError(`Describe what you want in at least ${MIN_NOTES} characters.`);

    setSending(true);
    try {
      await api("/customizations", { method: "POST", body: { productId, notes: text, images } });
      setSent(true);
      setNotes("");
      setImages([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send your request. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <details className={styles.disclosure}>
      <summary>Want this customized? Request a quote</summary>

      {!isLoaded ? null : !isSignedIn ? (
        <p className={styles.muted} style={{ marginTop: 12 }}>
          <Link href={`/sign-in?redirect_url=${encodeURIComponent(pathname)}`}>Sign in</Link> to request a customization. We reply with a price and a delivery time.
        </p>
      ) : sent ? (
        <div className={styles.form}>
          <p role="status" className={styles.success}>
            Request sent. We will email you as soon as it is reviewed.
          </p>
          <p className={styles.muted}>
            <Link href="/account/customizations">See your requests</Link> ·{" "}
            <button type="button" className={styles.linkButton} onClick={() => setSent(false)}>
              Send another
            </button>
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className={styles.form} noValidate>
          <p className={styles.muted}>
            Tell us what you would like changed on {productName}. We review it, then send you a final price and a delivery time. You only pay after you approve.
          </p>

          <div className={styles.field}>
            <label htmlFor="customization-notes">What would you like changed?</label>
            <textarea
              id="customization-notes"
              rows={5}
              className={styles.input}
              value={notes}
              maxLength={MAX_NOTES}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Colours, fabric, length, embroidery, measurements…"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="customization-images">Reference images (optional)</label>
            {images.length > 0 && (
              <div className={styles.thumbs}>
                {images.map((publicId, i) => {
                  const src = cloudinaryImage(publicId, 160, 160);
                  return (
                    <div key={publicId} className={styles.thumb}>
                      {src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt={`Reference image ${i + 1}`} width={80} height={80} />
                      ) : (
                        <div className={styles.thumbEmpty}>Image {i + 1}</div>
                      )}
                      <button type="button" className={styles.linkButton} onClick={() => setImages((list) => list.filter((id) => id !== publicId))}>
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {images.length < MAX_CUSTOMIZATION_IMAGES && (
              <input
                id="customization-images"
                type="file"
                accept={ALLOWED_TYPES.join(",")}
                multiple
                disabled={uploading}
                onChange={(e) => {
                  void onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            )}
            <span className={styles.hint}>
              {uploading ? "Uploading…" : `Up to ${MAX_CUSTOMIZATION_IMAGES} images, JPG, PNG or WebP, 10 MB each.`}
            </span>
          </div>

          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}

          <div>
            <button type="submit" className={styles.button} disabled={sending || uploading}>
              {sending ? "Sending…" : "Send request"}
            </button>
          </div>
        </form>
      )}
    </details>
  );
}