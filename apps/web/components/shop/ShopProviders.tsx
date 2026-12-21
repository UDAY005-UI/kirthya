"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useCartSync } from "../../lib/queries";
import CartDrawer from "./CartDrawer";
import { CartUIProvider } from "./cart-ui";

function CartSync() {
  useCartSync();
  return null;
}

export default function ShopProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } }),
  );

  return (
    <QueryClientProvider client={client}>
      <CartUIProvider>
        <CartSync />
        {children}
        <CartDrawer />
      </CartUIProvider>
    </QueryClientProvider>
  );
}