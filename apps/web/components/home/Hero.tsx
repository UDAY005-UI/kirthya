"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import { useState } from "react";

export default function Hero() {
  const [loaded, setLoaded] = useState(false);

  return (
    <section className="relative h-screen w-full overflow-hidden bg-[#EBE9DF]">
      <motion.div
        className="absolute inset-0"
        initial={{ clipPath: "inset(0% 0% 100% 0%)", scale: 1.15 }}
        animate={loaded ? { clipPath: "inset(0% 0% 0% 0%)", scale: 1 } : { clipPath: "inset(0% 0% 100% 0%)", scale: 1.15 }}
        transition={{ duration: 1.8, ease: [0.76, 0, 0.24, 1] }}
      >
        <Image
          src="https://res.cloudinary.com/dthpzuhja/image/upload/v1797004858/DSC06066_1_dtvjte.png"
          alt="Kirthya theme image"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
          onLoad={() => setLoaded(true)}
        />
      </motion.div>
    </section>
  );
}