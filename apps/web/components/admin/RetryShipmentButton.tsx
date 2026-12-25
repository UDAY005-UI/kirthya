"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";

/** Tries to book the shipment again. Safe to press repeatedly: it continues where it stopped. */
export default function RetryShipmentButton({ orderId }: { orderId: string }) {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick(): Promise<void> {
    setError(null);
    setBusy(true);
    try {
      await api(`/admin/orders/${orderId}/shipment`, { method: "POST" });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not book the shipment");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={busy} onClick={() => void onClick()}>
        {busy ? "Trying…" : "Retry"}
      </button>
      {error && (
        <div role="alert" style={{ color: "#c62828", fontSize: 12 }}>
          {error}
        </div>
      )}
    </div>
  );
}