"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../lib/api-client";
import { PROFILE_KEY, parsePhone, useProfile, type Profile } from "../../lib/profile";
import { useApi } from "../../lib/queries";
import styles from "./account.module.css";

export default function PhoneGate({ children }: { children: ReactNode }) {
  const api = useApi();
  const qc = useQueryClient();
  const profile = useProfile();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);

    const parsed = parsePhone(phone);
    if (!parsed.ok) return setError(parsed.error);

    setBusy(true);
    try {
      const updated = await api<Profile>("/me", { method: "PATCH", body: { phone: parsed.phone } });
      qc.setQueryData(PROFILE_KEY, updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your number. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (profile.isPending) return <p className={styles.muted}>Loading…</p>;

  if (profile.isError || !profile.data) {
    return (
      <div>
        <p role="alert" className={styles.formError}>
          We could not load your account.
        </p>
        <button type="button" className={styles.button} style={{ marginTop: 12 }} onClick={() => void profile.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  if (profile.data.phone) return <>{children}</>;

  return (
    <form onSubmit={onSubmit} className={styles.profile} noValidate>
      <h2 style={{ margin: 0 }}>One more thing before you order</h2>
      <p className={styles.muted}>Add your mobile number. We use it for delivery updates, and the courier may call it. You only need to do this once.</p>

      <div className={styles.field}>
        <label htmlFor="gate-phone">Mobile number</label>
        <div className={styles.phoneRow}>
          <span className={styles.prefix}>+91</span>
          <input
            id="gate-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            className={styles.input}
            value={phone}
            maxLength={14}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        {error && <span className={styles.error}>{error}</span>}
      </div>

      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}