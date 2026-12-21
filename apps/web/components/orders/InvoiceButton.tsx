"use client";

import { useAuth } from "@clerk/nextjs";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { downloadFile } from "../../lib/download";
import checkout from "../checkout/checkout.module.css";

interface Props {
  path: string;
  label?: string;
}

export default function InvoiceButton({ path, label = "Download invoice" }: Props) {
  const { getToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick(): Promise<void> {
    setError(null);
    setBusy(true);
    try {
      await downloadFile(path, await getToken(), "invoice.pdf");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not download the invoice");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" className={checkout.secondary} disabled={busy} onClick={() => void onClick()}>
        {busy ? "Preparing…" : label}
      </button>
      {error && (
        <span role="alert" style={{ color: "#b71c1c", marginLeft: 8, fontSize: 13 }}>
          {error}
        </span>
      )}
    </span>
  );
}