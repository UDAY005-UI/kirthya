import type { Metadata } from "next";
import OrderView from "../../../components/checkout/OrderView";
import Navbar from "../../../components/layout/Navbar";

export const metadata: Metadata = {
  title: "Your order · Kirthya",
  robots: { index: false, follow: false },
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8">
      <Navbar theme="dark" />
      <OrderView id={id} />
    </main>
  );
}