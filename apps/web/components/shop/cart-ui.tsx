"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

interface CartDrawerState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const CartDrawerContext = createContext<CartDrawerState>({ isOpen: false, open: () => undefined, close: () => undefined });

export function CartUIProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const value = useMemo<CartDrawerState>(() => ({ isOpen, open: () => setIsOpen(true), close: () => setIsOpen(false) }), [isOpen]);
  return <CartDrawerContext.Provider value={value}>{children}</CartDrawerContext.Provider>;
}

export const useCartDrawer = (): CartDrawerState => useContext(CartDrawerContext);