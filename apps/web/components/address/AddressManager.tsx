"use client";

import type { AddressInput } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { valuesFromAddress, type SavedAddress } from "../../lib/address-form";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";
import AddressForm from "./AddressForm";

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
      <div className="max-w-[800px] rounded-2xl border border-black/10 bg-white p-[26px]">
        <h2 className="mb-[26px] text-[1.618rem]">{editing.mode === "edit" ? "Edit address" : "Add a new address"}</h2>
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

  if (list.isPending) return <p className="text-base text-black/60">Loading your addresses…</p>;

  if (list.isError) {
    return (
      <div className="flex flex-col gap-[16px]">
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          We could not load your addresses.
        </p>
        <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-sm font-semibold !text-white transition-colors hover:bg-black/80" onClick={() => void list.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const addresses = list.data;

  return (
    <div className="flex flex-col gap-[26px]">
      {actionError && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          {actionError}
        </p>
      )}

      {addresses.length === 0 ? (
        <p className="text-base text-black/60">You have no saved addresses yet.</p>
      ) : (
        <ul className="m-0 grid list-none gap-[16px] p-0 sm:grid-cols-2 lg:grid-cols-3">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-col gap-[10px] rounded-2xl border border-black/10 bg-white p-[26px] text-base transition-colors hover:border-black">
              {a.isDefault && <span className="self-start rounded-full bg-black px-3 py-1 text-sm font-semibold text-white">Default</span>}
              <p>
                <strong>{a.receiverName}</strong> · {a.receiverPhone}
              </p>
              <p>{[a.house, a.street, a.area, a.landmark].filter(Boolean).join(", ")}</p>
              <p>
                {a.city}, {a.state} {a.pincode}
              </p>
              <div className="mt-auto flex flex-wrap gap-[16px] pt-[10px]">
                <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => setEditing({ mode: "edit", address: a })}>
                  Edit
                </button>
                {!a.isDefault && (
                  <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => void run(() => api(`/addresses/${a.id}/default`, { method: "POST" }), "Could not change the default")}>
                    Make default
                  </button>
                )}
                <button
                  type="button"
                  className="text-sm font-semibold text-red-700 underline underline-offset-4"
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
        <p className="text-base text-black/60">You can save up to {MAX_ADDRESSES} addresses. Delete one to add another.</p>
      ) : (
        <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-sm font-semibold !text-white transition-colors hover:bg-black/80" onClick={() => setEditing({ mode: "new" })}>
          Add a new address
        </button>
      )}
    </div>
  );
}