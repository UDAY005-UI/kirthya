"use client";

import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Mooli } from "next/font/google";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../lib/api-client";
import { PROFILE_KEY, parsePhone, useProfile, type Profile } from "../../lib/profile";
import { useApi } from "../../lib/queries";

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const button =
  "cursor-pointer rounded-full bg-black px-[26px] py-3 text-sm font-semibold text-white transition-opacity hover:opacity-85 disabled:cursor-default disabled:opacity-50";
const errorBox = "m-0 rounded-lg bg-red-100 px-4 py-3 text-base text-red-800";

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

  if (profile.isPending) return <p className="animate-pulse text-base text-black/60">Loading…</p>;

  if (profile.isError || !profile.data) {
    return (
      <div className="flex flex-col items-start gap-[16px]">
        <p role="alert" className={errorBox}>
          We could not load your account.
        </p>
        <button type="button" className={button} onClick={() => void profile.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  if (profile.data.phone) return <>{children}</>;

  return (
    <motion.form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-[16px] rounded-2xl border border-black/10 bg-white p-[26px]"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.618 }}
    >
      <h2 className={`${mooli.className} m-0 text-[1.272rem] font-normal sm:text-[1.618rem]`}>One more thing before you order</h2>
      <p className="m-0 text-base text-black/60">Add your mobile number. We use it for delivery updates, and the courier may call it. You only need to do this once.</p>

      <div className="flex flex-col gap-[10px]">
        <label htmlFor="gate-phone" className={`${mooli.className} text-lg`}>
          Mobile number
        </label>
        <div className="flex items-stretch overflow-hidden rounded-lg border border-black/10 focus-within:border-black">
          <span className="flex items-center border-r border-black/10 px-4 text-base">+91</span>
          <input
            id="gate-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base outline-none"
            value={phone}
            maxLength={14}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        {error && (
          <span role="alert" className="text-sm text-red-800">
            {error}
          </span>
        )}
      </div>

      <button type="submit" className={`${button} self-start`} disabled={busy}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </motion.form>
  );
}