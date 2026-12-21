"use client";

import { useState, useTransition } from "react";
import { archiveProduct } from "../../app/admin/products/actions";
import styles from "../../app/admin/admin.module.css";

export default function ArchiveButton({ id, name }: { id: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (!window.confirm(`Archive "${name}"? It will be hidden from the store, but old orders keep it.`)) return;
    startTransition(async () => {
      const result = await archiveProduct(id);
      setError(result.ok ? null : (result.error ?? "Could not archive the product"));
    });
  }

  return (
    <>
      <button type="button" className={styles.linkButton} disabled={pending} onClick={onClick}>
        {pending ? "Archiving…" : "Archive"}
      </button>
      {error && (
        <span role="alert" className={styles.lowStock}>
          {error}
        </span>
      )}
    </>
  );
}