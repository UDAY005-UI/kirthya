import { MAX_PRODUCT_IMAGES, productSchema, SIZES, type ProductInput, type Size } from "@repo/shared";
import type { AdminProduct, CategoryNode } from "./types";

export const DEFAULT_BOX_CM = 10;
export const DEFAULT_RETURN_DAYS = 7;

export interface VariantRow {
  size: Size;
  enabled: boolean;
  sku: string;
  stock: string;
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
  isReturnable: boolean;
  returnWindowDays: string;
  isReplaceable: boolean;
  fulfillmentType: "READY_STOCK" | "MADE_TO_ORDER";
  leadTimeDays: string;
  weightGrams: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  images: string[];
  variants: VariantRow[];
}

export type FieldErrors = Record<string, string>;

export type ValidationResult = { ok: true; data: ProductInput } | { ok: false; errors: FieldErrors };

export const emptyVariantRows = (): VariantRow[] =>
  SIZES.map((size) => ({ size, enabled: false, sku: "", stock: "0", priceDelta: "0" }));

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
    isReturnable: true,
    returnWindowDays: String(DEFAULT_RETURN_DAYS),
    isReplaceable: true,
    fulfillmentType: "READY_STOCK",
    leadTimeDays: "0",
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

export function findParentId(categories: CategoryNode[], categoryId: string): string {
  if (!categoryId) return "";
  const parent = categories.find((p) => p.id === categoryId || p.children.some((c) => c.id === categoryId));
  return parent?.id ?? "";
}

const parse = (s: string): number => (s.trim() === "" ? Number.NaN : Number(s));
const blank = (s: string): boolean => s.trim() === "";
const toPaise = (rupees: string): number => Math.round(parse(rupees) * 100);
const toRupees = (paise: number): string => (paise / 100).toFixed(2).replace(/\.00$/, "");

export function valuesFromProduct(p: AdminProduct): ProductFormValues {
  const rows = emptyVariantRows();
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
    isReturnable: p.isReturnable,
    returnWindowDays: String(p.returnWindowDays),
    isReplaceable: p.isReplaceable,
    fulfillmentType: p.fulfillmentType,
    leadTimeDays: String(p.leadTimeDays),
    weightGrams: String(p.weightGrams),
    lengthCm: String(p.lengthCm),
    widthCm: String(p.widthCm),
    heightCm: String(p.heightCm),
    images: [...p.images].sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.publicId),
    variants: rows.map((row) => {
      const v = p.variants.find((x) => x.size === row.size);
      return v
        ? { size: row.size, enabled: v.isActive, sku: v.sku ?? "", stock: String(v.stock ?? 0), priceDelta: toRupees(v.priceDelta) }
        : row;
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
  const madeToOrder = values.fulfillmentType === "MADE_TO_ORDER";

  for (const [key, message] of REQUIRED) {
    if (blank(String(values[key]))) errors[key] = message;
  }
  if (madeToOrder && blank(values.leadTimeDays)) errors.leadTimeDays = "Enter the lead time in days";
  if (enabled.length === 0) errors.variants = "Turn on at least one size";

  const slug = values.slug.trim() || slugify(values.name);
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
    isReturnable: values.isReturnable,
    isReplaceable: values.isReplaceable,
    returnWindowDays: values.isReturnable ? (blank(values.returnWindowDays) ? DEFAULT_RETURN_DAYS : parse(values.returnWindowDays)) : 0,
    fulfillmentType: values.fulfillmentType,
    leadTimeDays: madeToOrder ? parse(values.leadTimeDays) : 0,
    weightGrams: parse(values.weightGrams),
    lengthCm: boxCm(values.lengthCm),
    widthCm: boxCm(values.widthCm),
    heightCm: boxCm(values.heightCm),
    hsnCode: values.hsnCode.trim() || undefined,
    imagePublicIds: values.images.slice(0, MAX_PRODUCT_IMAGES),
    variants: enabled.map((r) => ({
      size: r.size,
      sku: r.sku.trim() || suggestSku(slug, r.size),
      stock: blank(r.stock) ? 0 : parse(r.stock),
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
      if (head === "variants" && typeof index === "number") {
        key = `variant.${enabled[index]?.size ?? "?"}.${String(field)}`;
      }
      if (key === "slug" && blank(values.name)) continue;
      if (!(key in errors)) errors[key] = friendly(key, issue.message);
    }
  }
  return { ok: false, errors };
}