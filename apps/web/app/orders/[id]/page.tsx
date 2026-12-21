import type { Metadata } from "next";
import styles from "../../../components/checkout/checkout.module.css";
import OrderView from "../../../components/checkout/OrderView";

export const metadata: Metadata = {
  title: "Your order · Kirthya",
  robots: { index: false, follow: false },
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className={styles.page}>
      <OrderView id={id} />
    </main>
  );
}