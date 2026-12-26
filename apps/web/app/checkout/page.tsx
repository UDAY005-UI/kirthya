import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import PhoneGate from "../../components/account/PhoneGate";
import CheckoutFlow from "../../components/checkout/CheckoutFlow";
import Navbar from "../../components/layout/Navbar";

export const metadata: Metadata = {
  title: "Checkout · Kirthya",
  robots: { index: false, follow: false },
};

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

export default function CheckoutPage() {
  return (
    <main className="min-h-screen w-full px-4 pb-16 pt-28 font-[family-name:var(--yaldevi-font)] font-light text-black md:px-8 md:pt-36">
      <Navbar theme="dark"/>
      <div className="mx-auto w-full max-w-200">
        <MotionConfig reducedMotion="user">
          <motion.div
            className="flex flex-wrap items-end justify-between gap-[16px]"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.618 }}
          >
            <h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>Checkout</h1>
            <Link href="/cart" className="text-base font-semibold underline underline-offset-4">
              Back to cart
            </Link>
          </motion.div>

          <motion.div className="mt-[42px]" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.618, delay: 0.1 }}>
            <PhoneGate>
              <CheckoutFlow />
            </PhoneGate>
          </motion.div>
        </MotionConfig>
      </div>
    </main>
  );
}