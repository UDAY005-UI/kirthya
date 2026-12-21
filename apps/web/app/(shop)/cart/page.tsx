import type { Metadata } from "next";
import CustomizationList from "../../../components/customization/CustomizationList";
import CartLines from "../../../components/shop/CartLines";
import styles from "../../../components/shop/shop.module.css";

export const metadata: Metadata = {
  title: "Your cart · Kirthya",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <main className={styles.page} style={{ maxWidth: 760 }}>
      <h1 className={styles.title}>Your cart</h1>
      <CartLines layout="page" />
      <div style={{ marginTop: 32 }}>
        <CustomizationList variant="cart" />
      </div>
    </main>
  );
}