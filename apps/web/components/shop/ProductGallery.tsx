"use client";

import { MotionConfig, motion } from "framer-motion";
import { useState } from "react";

export type GalleryImage = { src: string; thumb: string; alt: string };

const arrowClass =
  "absolute top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#1f1f1f] text-[#EBE9DF] md:hidden";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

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
    return (
      <MotionConfig reducedMotion="user">
        <motion.div
          className="aspect-3/4 w-full rounded-md bg-[#dcd9cc]"
          initial={{ opacity: 0, y: 32, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1, ease: EASE }}
        />
      </MotionConfig>
    );
  }

  const go = (step: number): void => setActive((i) => (i + step + count) % count);

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className="flex flex-col gap-3.5"
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, ease: EASE }}
      >
        <div className="relative">
          <div className="overflow-hidden rounded-md bg-[#dcd9cc]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <motion.img
              key={current.src}
              className="block aspect-3/4 w-full object-cover"
              src={current.src}
              alt={current.alt}
              width={900}
              height={1200}
              loading="eager"
              initial={{ opacity: 0, scale: 1.06 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8, ease: EASE }}
            />
          </div>

          {count > 1 && (
            <>
              <motion.button type="button" className={`${arrowClass} -left-3.5`} onClick={() => go(-1)} aria-label="Previous image" whileTap={{ scale: 0.9 }}>
                <Chevron direction="left" />
              </motion.button>
              <motion.button type="button" className={`${arrowClass} -right-3.5`} onClick={() => go(1)} aria-label="Next image" whileTap={{ scale: 0.9 }}>
                <Chevron direction="right" />
              </motion.button>
            </>
          )}
        </div>

        {count > 1 && (
          <div className="hidden flex-wrap gap-2.5 md:flex">
            {images.map((img, i) => (
              <motion.div
                key={img.src}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.6, delay: 0.3 + i * 0.08, ease: EASE }}
              >
                <button
                  type="button"
                  className={`block aspect-3/4 w-14 cursor-pointer overflow-hidden rounded border p-0 transition-opacity duration-300 ${
                    i === active ? "border-[#292929] opacity-100" : "border-transparent opacity-65"
                  }`}
                  onClick={() => setActive(i)}
                  aria-label={`Show image ${i + 1}`}
                  aria-current={i === active}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="block size-full object-cover" src={img.thumb} alt="" width={56} height={75} loading="lazy" />
                </button>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>
    </MotionConfig>
  );
}