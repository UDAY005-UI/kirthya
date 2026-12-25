import { MAX_PRODUCT_IMAGES, productSchema, SIZES, type ProductInput, type Size } from "@repo/shared";
import type { AdminProduct, CategoryNode } from "./types";

export const DEFAULT_BOX_CM = 10;

export interface VariantRow {
  size: Size;
  enabled: boolean;
  sku: string;
  priceDelta: string;
}

export interface ProductFormValues {
  name: string;
  slug: string;
  description: string;
  categoryId: string;
  basePrice: string;
  hsnCode: string;
  isActive: boolean;
  isCustomizable: boolean;
  customizationFee: string;
  stock: string;
  weightGrams: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  images: string[];
  variants: VariantRow[];
}

export type FieldErrors = Record<string, string>;

export type ValidationResult = { ok: true; data: ProductInput } | { ok: false; errors: FieldErrors };

export const emptyVariantRows = (): VariantRow[] => SIZES.map((size) => ({ size, enabled: false, sku: "", priceDelta: "0" }));

export function emptyValues(): ProductFormValues {
  return {
    name: "",
    slug: "",
    description: "",
    categoryId: "",
    basePrice: "",
    hsnCode: "",
    isActive: true,
    isCustomizable: false,
    customizationFee: "0",
    stock: "",
    weightGrams: "",
    lengthCm: "",
    widthCm: "",
    heightCm: "",
    images: [],
    variants: emptyVariantRows(),
  };
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function suggestSku(slug: string, size: Size): string {
  const base = slug.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "SKU";
  return `${base}-${size}`.slice(0, 64);
}

export function withSlugSuffix(input: ProductInput, suffix: string): ProductInput {
  return {
    ...input,
    slug: `${input.slug}-${suffix}`,
    variants: input.variants.map((v) => ({ ...v, sku: `${v.sku.slice(0, 64 - suffix.length - 1)}-${suffix}` })),
  };
}

export function findParentId(categories: CategoryNode[], categoryId: string): string {
  if (!categoryId) return "";
  const parent = categories.find((p) => p.id === categoryId || p.children.some((c) => c.id === categoryId));
  return parent?.id ?? "";
}

export function poolStock(stocks: number[]): number {
  const first = stocks[0] ?? 0;
  return stocks.every((s) => s === first) ? first : stocks.reduce((a, b) => a + b, 0);
}

const parse = (s: string): number => (s.trim() === "" ? Number.NaN : Number(s));
const blank = (s: string): boolean => s.trim() === "";
const toPaise = (rupees: string): number => Math.round(parse(rupees) * 100);
const toRupees = (paise: number): string => (paise / 100).toFixed(2).replace(/\.00$/, "");

export function valuesFromProduct(p: AdminProduct): ProductFormValues {
  const rows = emptyVariantRows();
  const active = p.variants.filter((v) => v.isActive);
  return {
    name: p.name,
    slug: p.slug,
    description: p.description ?? "",
    categoryId: p.category.id,
    basePrice: toRupees(p.basePrice),
    hsnCode: p.hsnCode ?? "",
    isActive: p.isActive,
    isCustomizable: p.isCustomizable,
    customizationFee: toRupees(p.customizationFee),
    stock: String(poolStock(active.map((v) => v.stock ?? 0))),
    weightGrams: String(p.weightGrams),
    lengthCm: String(p.lengthCm),
    widthCm: String(p.widthCm),
    heightCm: String(p.heightCm),
    images: [...p.images].sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.publicId),
    variants: rows.map((row) => {
      const v = p.variants.find((x) => x.size === row.size);
      return v ? { size: row.size, enabled: v.isActive, sku: v.sku ?? "", priceDelta: toRupees(v.priceDelta) } : row;
    }),
  };
}

function friendly(key: string, message: string): string {
  if (key === "hsnCode" && message === "Invalid") return "Use 4 to 8 digits";
  if (/^Expected number/.test(message)) return "Enter a number";
  if (/^Expected integer/.test(message)) return "Enter a whole number";
  const min = /^String must contain at least (\d+) character/.exec(message);
  if (min) return `Use at least ${min[1]} characters`;
  if (message === "Number must be greater than or equal to 0") return "Cannot be negative";
  if (/^Number must be/.test(message)) return message.replace(/^Number must be/, "Must be");
  if (/^Array must contain at least/.test(message)) return key === "variants" ? "Turn on at least one size" : message;
  return message;
}

const REQUIRED: [keyof ProductFormValues, string][] = [
  ["name", "Enter a product name"],
  ["categoryId", "Choose a category"],
  ["basePrice", "Enter the base price"],
  ["weightGrams", "Enter the packed weight in grams"],
];

export function validateProduct(values: ProductFormValues): ValidationResult {
  const errors: FieldErrors = {};
  const enabled = values.variants.filter((v) => v.enabled);

  for (const [key, message] of REQUIRED) {
    if (blank(String(values[key]))) errors[key] = message;
  }
  if (enabled.length === 0) errors.variants = "Turn on at least one size";

  const slug = values.slug.trim() || slugify(values.name);
  const stock = blank(values.stock) ? 0 : parse(values.stock);
  const boxCm = (v: string): number => (blank(v) ? DEFAULT_BOX_CM : parse(v));

  const input = {
    categoryId: values.categoryId,
    name: values.name.trim(),
    slug,
    description: values.description.trim() || undefined,
    basePrice: toPaise(values.basePrice),
    isActive: values.isActive,
    isCustomizable: values.isCustomizable,
    customizationFee: values.isCustomizable && !blank(values.customizationFee) ? toPaise(values.customizationFee) : 0,
    fulfillmentType: "READY_STOCK" as const,
    leadTimeDays: 0,
    weightGrams: parse(values.weightGrams),
    lengthCm: boxCm(values.lengthCm),
    widthCm: boxCm(values.widthCm),
    heightCm: boxCm(values.heightCm),
    hsnCode: values.hsnCode.trim() || undefined,
    imagePublicIds: values.images.slice(0, MAX_PRODUCT_IMAGES),
    variants: enabled.map((r) => ({
      size: r.size,
      sku: r.sku.trim() || suggestSku(slug, r.size),
      stock,
      priceDelta: blank(r.priceDelta) ? 0 : toPaise(r.priceDelta),
      isActive: true,
    })),
  };

  const parsed = productSchema.safeParse(input);
  if (parsed.success && Object.keys(errors).length === 0) return { ok: true, data: parsed.data };

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [head, index, field] = issue.path;
      let key = String(head ?? "form");

      if (key === "slug") {
        if (!blank(values.name) && !errors.name) errors.name = "Use some letters or numbers in the name";
        continue;
      }
      if (head === "variants" && typeof index === "number") {
        key = field === "stock" ? "stock" : `variant.${enabled[index]?.size ?? "?"}.${String(field)}`;
      }
      if (!(key in errors)) errors[key] = friendly(key, issue.message);
    }
  }
  return { ok: false, errors };
}