"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createProduct, updateProduct } from "../../app/admin/products/actions";
import { DEFAULT_BOX_CM, emptyVariantRows, findParentId, slugify, validateProduct, type FieldErrors, type ProductFormValues } from "../../lib/product-form";
import { applySizeDefaults, clearSizeDefaults, loadSizeDefaults, saveSizeDefaults } from "../../lib/size-defaults";
import type { CategoryNode } from "../../lib/types";
import ImageUploader from "./ImageUploader";
import VariantMatrix from "./VariantMatrix";

const headingCls = "font-[family-name:var(--font-joan)] text-[1.272rem] font-normal sm:text-[1.618rem]";
const sectionCls = "flex flex-col gap-[16px] rounded-2xl border border-black/10 bg-white p-[26px]";
const inputCls = "w-full rounded-full border border-black/10 bg-white px-4 py-2 text-base focus:border-black focus:outline-none";
const textareaCls = "w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-base focus:border-black focus:outline-none";
const gridCls = "grid items-start gap-[16px] sm:grid-cols-2";
const checkCls = "flex items-center gap-[10px] text-base";
const hintCls = "text-sm text-black/60";
const errorCls = "text-sm text-red-800";
const alertCls = "rounded-lg bg-red-100 px-4 py-3 text-base text-red-800";
const buttonCls = "rounded-full px-[26px] py-2 text-sm disabled:opacity-60";

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.618, delay },
});
const press = { whileHover: { y: -2 }, whileTap: { scale: 0.96 } };

interface Props {
  mode: "create" | "edit";
  productId?: string;
  categories: CategoryNode[];
  initial: ProductFormValues;
}

function Field({ id, label, error, hint, required, children }: { id: string; label: string; error?: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[10px]">
      <div className="flex items-baseline gap-2">
        <label htmlFor={id} className="text-base">{label}</label>
        {required && <span className={hintCls}>required</span>}
      </div>
      {children}
      {hint && <span className={hintCls}>{hint}</span>}
      {error && <span className={errorCls}>{error}</span>}
    </div>
  );
}

function Select({ id, value, placeholder, options, onChange }: { id: string; value: string; placeholder: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const all = [{ value: "", label: placeholder }, ...options];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div ref={ref} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button id={id} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${inputCls} flex items-center justify-between gap-[16px] text-left`}>
        <span className="truncate">{all.find((o) => o.value === value)?.label ?? placeholder}</span>
        <motion.svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 shrink-0" animate={{ rotate: open ? 180 : 0 }}>
          <path d="M5 8l5 5 5-5" />
        </motion.svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="absolute left-0 top-full z-30 mt-2 flex w-full list-none flex-col gap-1 rounded-2xl border border-black/10 bg-white p-2 shadow-[0_8px_32px_rgba(0,0,0,0.12)]"
          >
            {all.map((option) => (
              <li key={option.value}>
                <button
                  type="button"
                  aria-pressed={option.value === value}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`w-full rounded-full px-4 py-2 text-left text-base transition-colors ${option.value === value ? "bg-black font-semibold text-white" : "hover:bg-black/5"}`}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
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

  const parent = categories.find((c) => c.id === parentId);
  const hasSubcategories = Boolean(parent && parent.children.length > 0);

  // A new product starts with the sizes, extra charges and stock number from the last product added on this device
  useEffect(() => {
    if (mode !== "create") return;
    const stored = loadSizeDefaults();
    if (stored.sizes.length === 0 && !stored.stock) return;
    setValues((v) => ({ ...v, stock: stored.stock || v.stock, variants: applySizeDefaults(v.variants, stored.sizes) }));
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
    // A category with no subcategories (Bridal, Signature) is the category itself
    set("categoryId", chosen && chosen.children.length === 0 ? chosen.id : "");
  }

  function startFromEmpty(): void {
    clearSizeDefaults();
    set("variants", emptyVariantRows());
    set("stock", "");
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
    if (mode === "create") saveSizeDefaults(values.variants, values.stock);

    // Go back to the list the admin came from (so their category filter is kept)
    if (window.history.length > 1) router.back();
    else router.push("/admin/products");
  }

  return (
    <MotionConfig reducedMotion="user">
      <form onSubmit={onSubmit} className="flex w-full flex-col gap-[26px] font-[family-name:var(--yaldevi-font)] font-light text-black" noValidate>
        <motion.section className={sectionCls} {...fade(0.1)}>
          <h2 className={headingCls}>Details</h2>
          <Field id="name" label="Name" required error={errors.name}>
            <input id="name" className={inputCls} value={values.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field id="description" label="Description" error={errors.description} hint="Optional">
            <textarea id="description" rows={4} className={textareaCls} value={values.description} onChange={(e) => set("description", e.target.value)} />
          </Field>

          {categories.length === 0 && (
            <p role="alert" className={alertCls}>
              No categories exist yet, so a product cannot be saved. Create them with{" "}
              <code className="break-all">yarn workspace @repo/db exec tsx prisma/seed-categories.ts</code> and reload this page.
            </p>
          )}

          <div className={gridCls}>
            <Field id="parentCategory" label="Category" required error={hasSubcategories ? undefined : errors.categoryId}>
              <Select id="parentCategory" value={parentId} placeholder="Select a category" options={categories.map((c) => ({ value: c.id, label: c.name }))} onChange={onParentChange} />
            </Field>

            {hasSubcategories && parent && (
              <Field id="subcategory" label="Subcategory" required error={errors.categoryId}>
                <Select
                  id="subcategory"
                  value={parent.children.some((c) => c.id === values.categoryId) ? values.categoryId : ""}
                  placeholder="Select a subcategory"
                  options={parent.children.map((c) => ({ value: c.id, label: c.name }))}
                  onChange={(id) => set("categoryId", id)}
                />
              </Field>
            )}
          </div>

          <label className={checkCls}>
            <input type="checkbox" className="h-4 w-4 accent-black" checked={values.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            Active (visible in the store)
          </label>
        </motion.section>

        <motion.section className={sectionCls} {...fade(0.15)}>
          <h2 className={headingCls}>Price and tax</h2>
          <div className={gridCls}>
            <Field id="basePrice" label="Base price (₹)" required error={errors.basePrice} hint="Price including GST, before any size extra charge">
              <input id="basePrice" type="number" min={0} step="any" className={inputCls} value={values.basePrice} onChange={(e) => set("basePrice", e.target.value)} />
            </Field>
            <Field id="hsnCode" label="HSN code" error={errors.hsnCode} hint="Optional. 4 to 8 digits. Ask the client's CA.">
              <input id="hsnCode" className={inputCls} value={values.hsnCode} onChange={(e) => set("hsnCode", e.target.value)} />
            </Field>
          </div>
        </motion.section>

        <motion.section className={sectionCls} {...fade(0.2)}>
          <h2 className={headingCls}>Customization</h2>
          <label className={checkCls}>
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-black" checked={values.isCustomizable} onChange={(e) => set("isCustomizable", e.target.checked)} />
            Customizable (the admin approves a price first, and the piece is then made to order)
          </label>
          {values.isCustomizable && (
            <Field id="customizationFee" label="Customization fee (₹)" error={errors.customizationFee} hint="Optional. ₹0 if empty.">
              <input id="customizationFee" type="number" min={0} step="any" className={inputCls} value={values.customizationFee} onChange={(e) => set("customizationFee", e.target.value)} />
            </Field>
          )}
        </motion.section>

        <motion.section className={sectionCls} {...fade(0.25)}>
          <h2 className={headingCls}>Packed weight and size</h2>
          <p className={hintCls}>Only the weight is required. If you leave the box size empty we use {DEFAULT_BOX_CM} cm for each side, and the courier charges by the weight.</p>
          <div className={`${gridCls} lg:grid-cols-4`}>
            <Field id="weightGrams" label="Weight (grams)" required error={errors.weightGrams}>
              <input id="weightGrams" type="number" min={1} step={1} className={inputCls} value={values.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} />
            </Field>
            <Field id="lengthCm" label="Length (cm)" error={errors.lengthCm}>
              <input id="lengthCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={inputCls} value={values.lengthCm} onChange={(e) => set("lengthCm", e.target.value)} />
            </Field>
            <Field id="widthCm" label="Width (cm)" error={errors.widthCm}>
              <input id="widthCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={inputCls} value={values.widthCm} onChange={(e) => set("widthCm", e.target.value)} />
            </Field>
            <Field id="heightCm" label="Height (cm)" error={errors.heightCm}>
              <input id="heightCm" type="number" min={1} step={1} placeholder={String(DEFAULT_BOX_CM)} className={inputCls} value={values.heightCm} onChange={(e) => set("heightCm", e.target.value)} />
            </Field>
          </div>
        </motion.section>

        <motion.section className={sectionCls} {...fade(0.3)}>
          <h2 className={headingCls}>Images</h2>
          <ImageUploader
            value={values.images}
            error={errors.imagePublicIds}
            onChange={(ids) => {
              set("images", ids);
              clearErrors("imagePublicIds");
            }}
          />
        </motion.section>

        <motion.section className={sectionCls} {...fade(0.35)}>
          <h2 className={headingCls}>Stock and sizes</h2>
          <Field id="stock" label="Stock (total for all sizes)" error={errors.stock} hint="Optional, 0 if empty. How many pieces you have in total. Selling any size reduces this one number.">
            <input id="stock" type="number" min={0} step={1} className={inputCls} value={values.stock} onChange={(e) => set("stock", e.target.value)} />
          </Field>

          <p className={hintCls}>Turn on each size you sell (at least one is required). The extra charge is added to the base price, for example +2700 for XL. An empty SKU is made up for you.</p>
          {restored && (
            <p className={hintCls}>
              Sizes, extra charges and stock are filled in from the last product you added on this device. Change anything you like.{" "}
              <button type="button" className="font-semibold text-black underline underline-offset-4" onClick={startFromEmpty}>
                Start from empty
              </button>
            </p>
          )}
          <div className="min-w-0 overflow-x-auto">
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
          </div>
        </motion.section>

        {formError && (
          <p role="alert" className={alertCls}>
            {formError}
          </p>
        )}

        <div className="flex flex-col gap-[10px] sm:flex-row">
          <motion.button type="submit" disabled={saving} className={`${buttonCls} bg-black font-semibold text-white`} {...press}>
            {saving ? "Saving…" : mode === "create" ? "Create product" : "Save changes"}
          </motion.button>
          <motion.button type="button" className={`${buttonCls} border border-black/10 bg-white text-black`} onClick={() => (window.history.length > 1 ? router.back() : router.push("/admin/products"))} {...press}>
            Cancel
          </motion.button>
        </div>
      </form>
    </MotionConfig>
  );
}