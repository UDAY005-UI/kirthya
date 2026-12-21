import type { Metadata } from "next";
import CustomizationList from "../../../components/customization/CustomizationList";
import styles from "../../../components/shop/shop.module.css";

export const metadata: Metadata = {
  title: "Your customization requests · Kirthya",
  robots: { index: false, follow: false },
};

export default function CustomizationsPage() {
  return (
    <main className={styles.page} style={{ maxWidth: 800 }}>
      <h1 className={styles.title}>Your customization requests</h1>
      <CustomizationList variant="account" />
    </main>
  );
}