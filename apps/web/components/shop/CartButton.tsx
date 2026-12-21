"use client";

import { useCart } from "../../lib/queries";
import { useCartDrawer } from "./cart-ui";

export default function CartButton({ className }: { className?: string }) {
  const { count } = useCart();
  const drawer = useCartDrawer();

  return (
    <button type="button" className={className} onClick={drawer.open} aria-label={`Open cart, ${count} item${count === 1 ? "" : "s"}`}>
      Cart{count > 0 ? ` (${count})` : ""}
    </button>
  );
}