"use client";

import { suggestSku, type FieldErrors, type VariantRow } from "../../lib/product-form";
import { formatInr } from "../../lib/format";
import styles from "./ProductForm.module.css";

interface Props {
  rows: VariantRow[];
  basePrice: string;
  slug: string;
  errors: FieldErrors;
  onChange: (rows: VariantRow[]) => void;
}

function customerPays(basePrice: string, delta: string): string | null {
  const base = basePrice.trim() === "" ? Number.NaN : Number(basePrice);
  const extra = delta.trim() === "" ? 0 : Number(delta);
  if (!Number.isFinite(base) || !Number.isFinite(extra)) return null;
  return formatInr(Math.round((base + extra) * 100));
}

export default function VariantMatrix({ rows, basePrice, slug, errors, onChange }: Props) {
  function update(size: VariantRow["size"], patch: Partial<VariantRow>): void {
    onChange(rows.map((r) => (r.size === size ? { ...r, ...patch } : r)));
  }

  function toggle(row: VariantRow, enabled: boolean): void {
    update(row.size, { enabled, ...(enabled && !row.sku.trim() ? { sku: suggestSku(slug, row.size) } : {}) });
  }

  return (
    <div>
      <table className={styles.matrix}>
        <thead>
          <tr>
            <th>Sell</th>
            <th>Size</th>
            <th>SKU</th>
            <th>Stock</th>
            <th>Extra charge (₹)</th>
            <th>Customer pays</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const error = (field: string): string | undefined => errors[`variant.${row.size}.${field}`];
            const pays = row.enabled ? customerPays(basePrice, row.priceDelta) : null;
            return (
              <tr key={row.size}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Sell size ${row.size}`}
                    checked={row.enabled}
                    onChange={(e) => toggle(row, e.target.checked)}
                  />
                </td>
                <td>{row.size === "FREE_SIZE" ? "Free size" : row.size}</td>
                <td>
                  <input
                    type="text"
                    className={styles.input}
                    aria-label={`SKU ${row.size}`}
                    value={row.sku}
                    disabled={!row.enabled}
                    onChange={(e) => update(row.size, { sku: e.target.value })}
                  />
                  {error("sku") && <span className={styles.error}>{error("sku")}</span>}
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className={styles.input}
                    aria-label={`Stock ${row.size}`}
                    value={row.stock}
                    disabled={!row.enabled}
                    onChange={(e) => update(row.size, { stock: e.target.value })}
                  />
                  {error("stock") && <span className={styles.error}>{error("stock")}</span>}
                </td>
                <td>
                  <input
                    type="number"
                    step="any"
                    className={styles.input}
                    aria-label={`Extra charge ${row.size}`}
                    value={row.priceDelta}
                    disabled={!row.enabled}
                    onChange={(e) => update(row.size, { priceDelta: e.target.value })}
                  />
                  {error("priceDelta") && <span className={styles.error}>{error("priceDelta")}</span>}
                </td>
                <td>{pays ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {errors.variants && <span className={styles.error}>{errors.variants}</span>}
    </div>
  );
}