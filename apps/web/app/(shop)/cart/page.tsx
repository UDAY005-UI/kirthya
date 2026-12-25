import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import CustomizationList from "../../../components/customization/CustomizationList";
import Navbar from "../../../components/layout/Navbar";
import CartLines from "../../../components/shop/CartLines";

export const metadata: Metadata = {
  title: "Your cart · Kirthya",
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

export default function CartPage() {
  return (
    <main className={pageCls}>
      <Navbar theme="dark" />

      <MotionConfig reducedMotion="user">
        <motion.h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`} {...fade(0)}>
          Your cart
        </motion.h1>

        <motion.div className="mt-[42px] max-w-[800px]" {...fade(0.1)}>
          <CartLines layout="page" />
        </motion.div>

        <motion.div className="mt-[68px] max-w-[800px]" {...fade(0.2)}>
          <CustomizationList variant="cart" />
        </motion.div>
      </MotionConfig>
    </main>
  );
}