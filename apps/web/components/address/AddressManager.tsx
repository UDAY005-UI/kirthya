"use client";

import type { AddressInput } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { valuesFromAddress, type SavedAddress } from "../../lib/address-form";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";
import styles from "./address.module.css";
import AddressForm from "./AddressForm";

/** Same limit as the API. */
const MAX_ADDRESSES = 10;
const KEY = ["addresses"] as const;

type Editing = { mode: "new" } | { mode: "edit"; address: SavedAddress } | null;

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback);

export default function AddressManager() {
  const api = useApi();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api<SavedAddress[]>("/addresses") });
  const [editing, setEditing] = useState<Editing>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function save(data: AddressInput): Promise<string | null> {
    try {
      if (editing?.mode === "edit") await api(`/addresses/${editing.address.id}`, { method: "PATCH", body: data });
      else await api("/addresses", { method: "POST", body: data });
      await qc.invalidateQueries({ queryKey: KEY });
      setEditing(null);
      return null;
    } catch (err) {
      return messageOf(err, "Could not save the address");
    }
  }

  async function run(task: () => Promise<unknown>, fallback: string): Promise<void> {
    setActionError(null);
    try {
      await task();
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (err) {
      setActionError(messageOf(err, fallback));
    }
  }

  if (editing) {
    return (
      <div>
        <h2>{editing.mode === "edit" ? "Edit address" : "Add a new address"}</h2>
        <AddressForm
          key={editing.mode === "edit" ? editing.address.id : "new"}
          initial={editing.mode === "edit" ? valuesFromAddress(editing.address) : undefined}
          submitLabel={editing.mode === "edit" ? "Save changes" : "Save address"}
          onSubmit={save}
          onCancel={() => setEditing(null)}
        />
      </div>
    );
  }

  if (list.isPending) return <p className={styles.muted}>Loading your addresses…</p>;

  if (list.isError) {
    return (
      <div>
        <p role="alert" className={styles.formError}>
          We could not load your addresses.
        </p>
        <button type="button" className={styles.button} onClick={() => void list.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const addresses = list.data;

  return (
    <div>
      {actionError && (
        <p role="alert" className={styles.formError}>
          {actionError}
        </p>
      )}

      {addresses.length === 0 ? (
        <p className={styles.muted}>You have no saved addresses yet.</p>
      ) : (
        <ul className={styles.cards} style={{ listStyle: "none", padding: 0 }}>
          {addresses.map((a) => (
            <li key={a.id} className={styles.card}>
              {a.isDefault && <span className={styles.badge}>Default</span>}
              <p>
                <strong>{a.receiverName}</strong> · {a.receiverPhone}
              </p>
              <p>{[a.house, a.street, a.area, a.landmark].filter(Boolean).join(", ")}</p>
              <p>
                {a.city}, {a.state} {a.pincode}
              </p>
              <div className={styles.cardActions}>
                <button type="button" className={styles.linkButton} onClick={() => setEditing({ mode: "edit", address: a })}>
                  Edit
                </button>
                {!a.isDefault && (
                  <button type="button" className={styles.linkButton} onClick={() => void run(() => api(`/addresses/${a.id}/default`, { method: "POST" }), "Could not change the default")}>
                    Make default
                  </button>
                )}
                <button
                  type="button"
                  className={styles.linkButtonDanger}
                  onClick={() => {
                    if (window.confirm("Delete this address?")) void run(() => api(`/addresses/${a.id}`, { method: "DELETE" }), "Could not delete the address");
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {addresses.length >= MAX_ADDRESSES ? (
        <p className={styles.muted}>You can save up to {MAX_ADDRESSES} addresses. Delete one to add another.</p>
      ) : (
        <button type="button" className={styles.button} onClick={() => setEditing({ mode: "new" })}>
          Add a new address
        </button>
      )}
    </div>
  );
}