"use client";

import { useState } from "react";

export type GalleryImage = { src: string; thumb: string; alt: string };

const arrowClass =
  "absolute top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#1f1f1f] text-[#EBE9DF] md:hidden";

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction === "left" ? "M15 18l-6-6 6-6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

export default function ProductGallery({ images }: { images: GalleryImage[] }) {
  const [active, setActive] = useState(0);
  const count = images.length;
  const current = images[active] ?? images[0];

  if (!current) {
    return <div className="aspect-3/4 w-full rounded-md bg-[#dcd9cc]" />;
  }

  const go = (step: number): void => setActive((i) => (i + step + count) % count);

  return (
    <div className="flex flex-col gap-3.5">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="block aspect-3/4 w-full rounded-md bg-[#dcd9cc] object-cover" src={current.src} alt={current.alt} width={900} height={1200} loading="eager" />

        {count > 1 && (
          <>
            <button type="button" className={`${arrowClass} -left-3.5`} onClick={() => go(-1)} aria-label="Previous image">
              <Chevron direction="left" />
            </button>
            <button type="button" className={`${arrowClass} -right-3.5`} onClick={() => go(1)} aria-label="Next image">
              <Chevron direction="right" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="hidden flex-wrap gap-2.5 md:flex">
          {images.map((img, i) => (
            <button
              key={img.src}
              type="button"
              className={`aspect-3/4 w-14 cursor-pointer overflow-hidden rounded border p-0 ${
                i === active ? "border-[#292929] opacity-100" : "border-transparent opacity-65"
              }`}
              onClick={() => setActive(i)}
              aria-label={`Show image ${i + 1}`}
              aria-current={i === active}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="block size-full object-cover" src={img.thumb} alt="" width={56} height={75} loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}