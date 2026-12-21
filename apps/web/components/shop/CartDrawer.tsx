"use client";

import { useEffect, useRef } from "react";
import { useCartDrawer } from "./cart-ui";
import CartLines from "./CartLines";
import styles from "./shop.module.css";

export default function CartDrawer() {
  const { isOpen, close } = useCartDrawer();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; 
    closeRef.current?.focus();

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={close}>
      <aside role="dialog" aria-modal="true" aria-label="Shopping cart" className={styles.panel} onClick={(e) => e.stopPropagation()}>
        <div className={styles.panelHeader}>
          <h2>Your cart</h2>
          <button ref={closeRef} type="button" className={styles.closeButton} aria-label="Close cart" onClick={close}>
            ×
          </button>
        </div>
        <CartLines layout="drawer" />
      </aside>
    </div>
  );
}