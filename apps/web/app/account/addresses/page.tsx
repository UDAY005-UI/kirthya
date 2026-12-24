import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import AddressManager from "../../../components/address/AddressManager";
import Navbar from "../../../components/layout/Navbar";

export const metadata: Metadata = {
  title: "Saved addresses · Kirthya",
  robots: { index: false, follow: false },
};

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const pageCls = "mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8";

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

export default function AddressesPage() {
  return (
    <main className={pageCls}>
      <Navbar theme="dark" />

      <MotionConfig reducedMotion="user">
        <motion.h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`} {...fade(0)}>
          Saved addresses
        </motion.h1>

        <motion.div className="mt-[42px]" {...fade(0.1)}>
          <AddressManager />
        </motion.div>
      </MotionConfig>
    </main>
  );
}