import type { Metadata } from "next";
import PhoneGate from "../../components/account/PhoneGate";
import CheckoutFlow from "../../components/checkout/CheckoutFlow";
import styles from "../../components/checkout/checkout.module.css";

export const metadata: Metadata = {
  title: "Checkout · Kirthya",
  robots: { index: false, follow: false },
};

export default function CheckoutPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Checkout</h1>
      <PhoneGate>
        <CheckoutFlow />
      </PhoneGate>
    </main>
  );
}