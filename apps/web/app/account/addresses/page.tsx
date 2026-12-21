import type { Metadata } from "next";
import styles from "../../../components/address/address.module.css";
import AddressManager from "../../../components/address/AddressManager";

export const metadata: Metadata = {
  title: "Saved addresses · Kirthya",
  robots: { index: false, follow: false },
};

export default function AddressesPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Saved addresses</h1>
      <AddressManager />
    </main>
  );
}