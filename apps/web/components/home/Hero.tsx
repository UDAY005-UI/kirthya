"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

const DESKTOP_IMAGE = "https://res.cloudinary.com/dthpzuhja/image/upload/f_auto,q_auto,c_limit,w_1920/v1797004858/DSC06066_1_dtvjte.png";
const PHONE_IMAGE = "https://res.cloudinary.com/dthpzuhja/image/upload/f_auto,q_auto,c_limit,w_1080/v1798178985/image_2_hsfoq9.png";

export default function Hero() {
  const imageRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (imageRef.current?.complete) {
      setLoaded(true);
    }
  }, []);

  return (
    <section className="relative h-screen w-full overflow-hidden bg-[#EBE9DF]">
      <motion.div
        className="absolute inset-0"
        initial={{ clipPath: "inset(0% 0% 100% 0%)", scale: 1.15 }}
        animate={loaded ? { clipPath: "inset(0% 0% 0% 0%)", scale: 1 } : { clipPath: "inset(0% 0% 100% 0%)", scale: 1.15 }}
        transition={{ duration: 1.8, ease: [0.76, 0, 0.24, 1] }}
      >
        <picture>
          <source media="(max-width: 767px)" srcSet={PHONE_IMAGE} />
          <img
            ref={imageRef}
            src={DESKTOP_IMAGE}
            alt="Kirthya theme image"
            fetchPriority="high"
            className="h-full w-full object-cover object-center"
            onLoad={() => setLoaded(true)}
          />
        </picture>
      </motion.div>
    </section>
  );
}