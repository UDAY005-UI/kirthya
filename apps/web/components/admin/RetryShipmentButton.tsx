"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";

export default function RetryShipmentButton({ orderId, isReturn }: { orderId: string; isReturn: boolean }) {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick(): Promise<void> {
    setError(null);
    setBusy(true);
    try {
      await api(isReturn ? `/admin/orders/${orderId}/returns/approve` : `/admin/orders/${orderId}/shipment`, { method: "POST" });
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