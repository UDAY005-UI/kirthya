"use client";

import { useAuth } from "@clerk/nextjs";
import type { CartQuoteResponse } from "@repo/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { apiFetch, type ApiOptions } from "./api-client";
import {
  addLine,
  clearCart,
  EMPTY_CART,
  getCartSnapshot,
  mergePayload,
  removeLine,
  setLineQty,
  subscribeToCart,
  writeCart,
  type CartLine,
} from "./cart-store";

export const SERVER_CART_KEY = ["cart", "server"] as const;

export const EMPTY_QUOTE: CartQuoteResponse = {
  lines: [],
  issues: [],
  subtotal: 0,
  shippingFee: 0,
  discount: 0,
  total: 0,
  currency: "INR",
};

export function useApi() {
  const { getToken } = useAuth();
  return useCallback(
    async <T,>(path: string, opts: Omit<ApiOptions, "token"> = {}): Promise<T> =>
      apiFetch<T>(path, { ...opts, token: await getToken() }),
    [getToken],
  );
}

export function useGuestCart(): CartLine[] {
  return useSyncExternalStore(subscribeToCart, getCartSnapshot, () => EMPTY_CART);
}

const lineKey = (l: { variantId: string; customizationId?: string | null }): string => `${l.variantId}|${l.customizationId ?? ""}`;

export function itemsFromQuote(quote: CartQuoteResponse): CartLine[] {
  return quote.lines.map((l) => ({
    variantId: l.variantId,
    qty: l.qty,
    ...(l.customizationId ? { customizationId: l.customizationId } : {}),
  }));
}

export function optimisticQuote(previous: CartQuoteResponse | undefined, items: CartLine[]): CartQuoteResponse | undefined {
  if (!previous) return undefined;
  const wanted = new Map(items.map((i) => [lineKey(i), i.qty]));
  const lines = previous.lines.flatMap((l) => {
    const qty = wanted.get(lineKey(l));
    return qty ? [{ ...l, qty, lineTotal: l.unitPrice * qty }] : [];
  });
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { ...previous, lines, subtotal, total: subtotal + previous.shippingFee - previous.discount };
}

export function useCart() {
  const { isLoaded, isSignedIn } = useAuth();
  const api = useApi();
  const guest = useGuestCart();

  const query = useQuery<CartQuoteResponse>({
    queryKey: isSignedIn ? SERVER_CART_KEY : ["cart", "guest", guest],
    enabled: isLoaded,
    placeholderData: keepPreviousData,
    queryFn: () => {
      if (isSignedIn) return api<CartQuoteResponse>("/cart");
      if (guest.length === 0) return Promise.resolve(EMPTY_QUOTE);
      return api<CartQuoteResponse>("/cart/quote", { method: "POST", body: { items: guest } });
    },
  });

  const quote = query.data ?? EMPTY_QUOTE;
  const count = (isSignedIn ? quote.lines : guest).reduce((sum, l) => sum + l.qty, 0);

  return {
    quote,
    count,
    signedIn: Boolean(isSignedIn),
    isLoading: !isLoaded || query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useCartActions() {
  const { isSignedIn } = useAuth();
  const api = useApi();
  const qc = useQueryClient();

  const replace = useMutation<CartQuoteResponse, Error, CartLine[], { previous?: CartQuoteResponse }>({
    mutationFn: (items) => api<CartQuoteResponse>("/cart", { method: "PUT", body: { items } }),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: SERVER_CART_KEY });
      const previous = qc.getQueryData<CartQuoteResponse>(SERVER_CART_KEY);
      const guess = optimisticQuote(previous, items);
      if (guess) qc.setQueryData(SERVER_CART_KEY, guess);
      return { previous };
    },
    onError: (_err, _items, ctx) => {
      if (ctx?.previous) qc.setQueryData(SERVER_CART_KEY, ctx.previous); // roll back
    },
    onSuccess: (quote) => qc.setQueryData(SERVER_CART_KEY, quote),
    onSettled: () => qc.invalidateQueries({ queryKey: SERVER_CART_KEY }),
  });

  /** The server cart as it is now. If it cannot be read, nothing is written: a PUT with an empty list would wipe it. */
  const serverItems = async (): Promise<CartLine[]> =>
    itemsFromQuote(await qc.ensureQueryData({ queryKey: SERVER_CART_KEY, queryFn: () => api<CartQuoteResponse>("/cart") }));

  const add = useCallback(
    async (variantId: string, qty = 1): Promise<void> => {
      if (!isSignedIn) return writeCart(addLine(getCartSnapshot(), variantId, qty));
      await replace.mutateAsync(addLine(await serverItems(), variantId, qty));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSignedIn, replace.mutateAsync],
  );

  const setQty = useCallback(
    async (line: { variantId: string; customizationId?: string }, qty: number): Promise<void> => {
      if (!isSignedIn) return writeCart(setLineQty(getCartSnapshot(), line.variantId, qty));
      await replace.mutateAsync(setLineQty(await serverItems(), line.variantId, qty, line.customizationId));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSignedIn, replace.mutateAsync],
  );

  const remove = useCallback(
    async (line: { variantId: string; customizationId?: string }): Promise<void> => {
      if (!isSignedIn) return writeCart(removeLine(getCartSnapshot(), line.variantId));
      await replace.mutateAsync(removeLine(await serverItems(), line.variantId, line.customizationId));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSignedIn, replace.mutateAsync],
  );

  /** Drops unavailable items and lowers quantities to what is in stock, so the cart can be checked out. */
  const syncToQuote = useCallback(
    async (quote: CartQuoteResponse): Promise<void> => {
      if (!isSignedIn) return writeCart(itemsFromQuote(quote));
      await replace.mutateAsync(itemsFromQuote(quote));
    },
    [isSignedIn, replace],
  );

  return { add, setQty, remove, syncToQuote, pending: replace.isPending };
}

/**
 * Keep the cart in step with login. On sign-in the guest cart is merged into the server cart and then cleared.
 * If the merge fails, the guest cart stays and the next page load tries again. On sign-out the server cart is dropped from memory.
 */
export function useCartSync(): void {
  const { isLoaded, isSignedIn } = useAuth();
  const api = useApi();
  const qc = useQueryClient();
  const merging = useRef(false);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      qc.removeQueries({ queryKey: SERVER_CART_KEY });
      return;
    }

    const guest = getCartSnapshot();
    if (guest.length === 0 || merging.current) return;

    merging.current = true;
    api<CartQuoteResponse>("/cart/merge", { method: "POST", body: mergePayload(guest) })
      .then((quote) => {
        clearCart();
        qc.setQueryData(SERVER_CART_KEY, quote);
      })
      .catch(() => undefined)
      .finally(() => {
        merging.current = false;
      });
  }, [isLoaded, isSignedIn, api, qc]);
}