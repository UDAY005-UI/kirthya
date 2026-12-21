"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { createProduct, updateProduct } from "../../app/admin/products/actions";
import {
  DEFAULT_BOX_CM,
  DEFAULT_RETURN_DAYS,
  emptyVariantRows,
  findParentId,
  slugify,
  validateProduct,
  type FieldErrors,
  type ProductFormValues,
} from "../../lib/product-form";
import { applySizeDefaults, clearSizeDefaults, loadSizeDefaults, saveSizeDefaults } from "../../lib/size-defaults";
import type { CategoryNode } from "../../lib/types";
import ImageUploader from "./ImageUploader";
import styles from "./ProductForm.module.css";
import VariantMatrix from "./VariantMatrix";

interface Props {
  mode: "create" | "edit";
  productId?: string;
  categories: CategoryNode[];
  initial: ProductFormValues;
}

function Field({ id, label, error, hint, required, children }: { id: string; label: string; error?: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
        <label htmlFor={id}>{label}</label>
        {required && <span className={styles.hint}>required</span>}
      </div>
      {children}
      {hint && <span className={styles.hint}>{hint}</span>}
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}

export default function ProductForm({ mode, productId, categories, initial }: Props) {
  const router = useRouter();
  const [values, setValues] = useState<ProductFormValues>(initial);
  const [parentId, setParentId] = useState(() => findParentId(categories, initial.categoryId));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const [slugTouched, setSlugTouched] = useState(mode === "edit");

  const parent = categories.find((c) => c.id === parentId);
  const hasSubcategories = Boolean(parent && parent.children.length > 0);

  useEffect(() => {
    if (mode !== "create") return;
    const stored = loadSizeDefaults();
    if (stored.length === 0) return;
    setValues((v) => ({ ...v, variants: applySizeDefaults(v.variants, stored) }));
    setRestored(true);
  }, [mode]);

  function set<K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]): void {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  }

  function clearErrors(prefix: string): void {
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(prefix))));
  }

  function onParentChange(id: string): void {
    setParentId(id);
    const chosen = categories.find((c) => c.id === id);
    set("categoryId", chosen && chosen.children.length === 0 ? chosen.id : "");
  }

  function startFromEmpty(): void {
    clearSizeDefaults();
    set("variants", emptyVariantRows());
    setRestored(false);
  }

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setFormError(null);

    const result = validateProduct(values);
    const needsSubcategory = hasSubcategories && !parent?.children.some((c) => c.id === values.categoryId);
    if (!result.ok || needsSubcategory) {
      setErrors({ ...(result.ok ? {} : result.errors), ...(needsSubcategory ? { categoryId: "Choose a subcategory" } : {}) });
      setFormError("Please fix the highlighted fields.");
      return;
    }

    setSaving(true);
    const response = mode === "create" ? await createProduct(result.data) : await updateProduct(productId ?? "", result.data);
    setSaving(false);

    if (!response.ok) {
      setFormError(response.error ?? "Could not save the product");
      return;
    }
    if (mode === "create") saveSizeDefaults(values.variants);

    if (window.history.length > 1) router.back();
    else router.push("/admin/products");
  }

  const madeToOrder = values.fulfillmentType === "MADE_TO_ORDER";

  return (
    <form onSubmit={onSubmit} className={styles.form} noValidate>
      <section className={styles.section}>
        <h2>Details</h2>
        <Field id="name" label="Name" required error={errors.name}>
          <input
            id="name"
            className={styles.input}
            value={values.name}
            onChange={(e) => {
              set("name", e.target.value);
              if (!slugTouched) set("slug", slugify(e.target.value));
            }}
          />
        </Field>
        <Field id="slug" label="Slug" error={errors.slug} hint="Optional. Used in the product link, for example /p/blush-lehenga. Made from the name if left empty.">
          <input
            id="slug"
            className={styles.input}
            value={values.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value);
            }}
          />
        </Field>
        <Field id="description" label="Description" error={errors.description} hint="Optional">
          <textarea id="description" rows={4} className={styles.input} value={values.description} onChange={(e) => set("description", e.target.value)} />
        </Field>

        {categories.length === 0 && (
          <p role="alert" className={styles.formError}>
            No categories exist yet, so a product cannot be saved. Create them with{" "}
            <code>yarn workspace @repo/db exec tsx prisma/seed-categories.ts</code> and reload this page.
          </p>
        )}

        <div className={styles.grid}>
          <Field id="parentCategory" label="Category" required error={hasSubcategories ? undefined : errors.categoryId}>
            <select id="parentCategory" className={styles.input} value={parentId} onChange={(e) => onParentChange(e.target.value)}>
              <option value="">Select a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          {hasSubcategories && parent && (
            <Field id="subcategory" label="Subcategory" required error={errors.categoryId}>
              <select
                id="subcategory"
                className={styles.input}
                value={parent.children.some((c) => c.id === values.categoryId) ? values.categoryId : ""}
                onChange={(e) => set("categoryId", e.target.value)}
              >
                <option value="">Select a subcategory</option>
                {parent.children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <label className={styles.check}>
          <input type="checkbox" checked={values.isActive} onChange={(e) => set("isActive", e.target.checked)} />
          Active (visible in the store)
        </label>
      </section>

      <section className={styles.section}>
        <h2>Price and tax</h2>
        <div className={styles.grid}>
          <Field id="basePrice" label="Base price (₹)" required error={errors.basePrice} hint="Price including GST, before any size extra charge">
            <input id="basePrice" type="number" min={0} step="any" className={styles.input} value={values.basePrice} onChange={(e) => set("basePrice", e.target.value)} />
          </Field>
          <Field id="hsnCode" label="HSN code" error={errors.hsnCode} hint="Optional. 4 to 8 digits. Ask the client's CA.">
            <input id="hsnCode" className={styles.input} value={values.hsnCode} onChange={(e) => set("hsnCode", e.target.value)} />
          </Field>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Customization, returns and fulfilment</h2>
        <label className={styles.check}>
          <input type="checkbox" checked={values.isCustomizable} onChange={(e) => set("isCustomizable", e.target.checked)} />
          Customizable (the admin approves a price first)
        </label>
        {values.isCustomizable && (
          <Field id="customizationFee" label="Customization fee (₹)" error={errors.customizationFee} hint="Optional. ₹0 if empty.">
            <input id="customizationFee" type="number" min={0} step="any" className={styles.input} value={values.customizationFee} onChange={(e) => set("customizationFee", e.target.value)} />
          </Field>
        )}
        <label className={styles.check}>
          <input type="checkbox" checked={values.isReturnable} onChange={(e) => set("isReturnable", e.target.checked)} />
          Returnable
        </label>
        {values.isReturnable && (
          <Field id="returnWindowDays" label="Return window (days)" error={errors.returnWindowDays} hint={`Optional. ${DEFAULT_RETURN_DAYS} days if empty.`}>
            <input id="returnWindowDays" type="number" min={0} max={60} step={1} className={styles.input} value={values.returnWindowDays} onChange={(e) => set("returnWindowDays", e.target.value)} />
          </Field>
        )}
        <label className={styles.check}>
          <input type="checkbox" checked={values.isReplaceable} onChange={(e) => set("isReplaceable", e.target.checked)} />
          Replaceable
        </label>
        <div className={styles.grid}>
          <Field id="fulfillmentType" label="Fulfilment">
            <select id="fulfillmentType" className={styles.input} value={values.fulfillmentType} onChange={(e) => set("fulfillmentType", e.target.value as ProductFormValues["fulfillmentType"])}>
              <option value="READY_STOCK">Ready stock</option>
              <option value="MADE_TO_ORDER">Made to order</option>
            </select>
          </Field>
          {madeToOrder && (
            <Field id="leadTimeDays" label="Lead time (days)" required error={errors.leadTimeDays} hint="Customers are told their delivery date from this">
              <input id="leadTimeDays" type="number" min={1} step={1} className={styles.input} value={values.leadTimeDays} onChange={(e) => set("leadTimeDays", e.target.value)} />
            </Field>
          )}
        </div>
      </section>

      <section className={styles.section}>
        <h2>Packed weight and size</h2>
        <p className={styles.hint}>Only the weight is required. If you leave the box size empty we use {DEFAULT_BOX_CM} cm for each side, and the courier charges by the weight.</p>
        <div className={styles.grid}>
          <Field id="weightGrams" label="Weight (grams)" required error={errors.weightGrams}>
            <input id="weightGrams" type="number" min={1} step={1} className={styles.input} value={values.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} />
          </Field>
          <Field id="lengthCm" label="Length (cm)" error={errors.lengthCm}>
            <input id="lengthCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={styles.input} value={values.lengthCm} onChange={(e) => set("lengthCm", e.target.value)} />
          </Field>
          <Field id="widthCm" label="Width (cm)" error={errors.widthCm}>
            <input id="widthCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={styles.input} value={values.widthCm} onChange={(e) => set("widthCm", e.target.value)} />
          </Field>
          <Field id="heightCm" label="Height (cm)" error={errors.heightCm}>
            <input id="heightCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={styles.input} value={values.heightCm} onChange={(e) => set("heightCm", e.target.value)} />
          </Field>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Images</h2>
        <ImageUploader
          value={values.images}
          error={errors.imagePublicIds}
          onChange={(ids) => {
            set("images", ids);
            clearErrors("imagePublicIds");
          }}
        />
      </section>

      <section className={styles.section}>
        <h2>Sizes, stock and price</h2>
        <p className={styles.hint}>
          Turn on each size you sell (at least one is required). The extra charge is added to the base price, for example +2700 for XL. Stock and SKU are optional: empty stock means 0 and an empty SKU
          is made up for you.
        </p>
        {restored && (
          <p className={styles.hint}>
            Sizes, stock and extra charges are filled in from the last product you added on this device. Change anything you like.{" "}
            <button type="button" className={styles.small} onClick={startFromEmpty}>
              Start from empty
            </button>
          </p>
        )}
        <VariantMatrix
          rows={values.variants}
          basePrice={values.basePrice}
          slug={values.slug || slugify(values.name)}
          errors={errors}
          onChange={(rows) => {
            set("variants", rows);
            clearErrors("variant");
          }}
        />
      </section>

      {formError && (
        <p role="alert" className={styles.formError}>
          {formError}
        </p>
      )}

      <div className={styles.footer}>
        <button type="submit" disabled={saving} className={styles.secondary} style={{ background: "#1a1a1a", color: "#fff" }}>
          {saving ? "Saving…" : mode === "create" ? "Create product" : "Save changes"}
        </button>
        <button type="button" className={styles.secondary} onClick={() => (window.history.length > 1 ? router.back() : router.push("/admin/products"))}>
          Cancel
        </button>
      </div>
    </form>
  );
}