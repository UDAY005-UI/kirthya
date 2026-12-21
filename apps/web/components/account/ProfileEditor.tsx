"use client";

import { useUser } from "@clerk/nextjs";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { PROFILE_KEY, parseName, parsePhone, useProfile, type Profile } from "../../lib/profile";
import { useApi } from "../../lib/queries";
import styles from "./account.module.css";

function Avatar({ imageUrl, label }: { imageUrl?: string | null; label: string }) {
  if (imageUrl) {
    return <img src={imageUrl} alt="Your profile picture" width={72} height={72} className={styles.avatar} />;
  }
  return (
    <div className={styles.avatarFallback} aria-hidden="true">
      {label.trim().charAt(0).toUpperCase() || "?"}
    </div>
  );
}

function ProfileFields({ profile }: { profile: Profile }) {
  const { user } = useUser();
  const api = useApi();
  const qc = useQueryClient();
  const router = useRouter();

  const [saved, setSaved] = useState(profile);
  const [name, setName] = useState(profile.name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);

    const body: { name?: string; phone?: string } = {};
    const nextErrors: { name?: string; phone?: string } = {};

    if (name.trim() !== (saved.name ?? "")) {
      const parsed = parseName(name);
      if (parsed.ok) body.name = parsed.name;
      else nextErrors.name = parsed.error;
    }
    if (phone.trim() !== (saved.phone ?? "")) {
      const parsed = parsePhone(phone);
      if (parsed.ok) body.phone = parsed.phone;
      else nextErrors.phone = parsed.error;
    }

    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.phone) return;
    if (body.name === undefined && body.phone === undefined) {
      setSuccess("There is nothing new to save.");
      return;
    }

    setBusy(true);
    try {
      const updated = await api<Profile>("/me", { method: "PATCH", body });
      setSaved(updated);
      setName(updated.name ?? "");
      setPhone(updated.phone ?? "");
      qc.setQueryData(PROFILE_KEY, updated);
      router.refresh();
      setSuccess("Your details are saved.");
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save your details. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.profile} noValidate>
      <div className={styles.identity}>
        <Avatar imageUrl={user?.imageUrl} label={saved.name ?? saved.email} />
        <div>
          <strong>{saved.name ?? "Add your name"}</strong>
          <p className={styles.muted}>Your picture comes from your sign-in account.</p>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="profile-email">Email</label>
        <input id="profile-email" className={styles.input} value={saved.email} readOnly />
        <span className={styles.hint}>This is how you sign in, so it cannot be changed here.</span>
      </div>

      <div className={styles.field}>
        <label htmlFor="profile-name">Full name</label>
        <input id="profile-name" autoComplete="name" className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
        {errors.name && <span className={styles.error}>{errors.name}</span>}
      </div>

      <div className={styles.field}>
        <label htmlFor="profile-phone">Mobile number</label>
        <div className={styles.phoneRow}>
          <span className={styles.prefix}>+91</span>
          <input
            id="profile-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            className={styles.input}
            value={phone}
            maxLength={14}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <span className={styles.hint}>Needed to place an order. We use it for delivery updates, and the courier may call it.</span>
        {errors.phone && <span className={styles.error}>{errors.phone}</span>}
      </div>

      {formError && (
        <p role="alert" className={styles.formError}>
          {formError}
        </p>
      )}
      {success && (
        <p role="status" className={styles.success}>
          {success}
        </p>
      )}

      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}

export default function ProfileEditor() {
  const profile = useProfile();

  if (profile.isPending) return <p className={styles.muted}>Loading your details…</p>;

  if (profile.isError || !profile.data) {
    return (
      <div>
        <p role="alert" className={styles.formError}>
          We could not load your details.
        </p>
        <button type="button" className={styles.button} style={{ marginTop: 12 }} onClick={() => void profile.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  return <ProfileFields profile={profile.data} />;
}