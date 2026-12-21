import { formatInr } from "./format";

export interface AuditEntry {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: { id: string; email: string; name: string | null } | null;
  before: unknown;
  after: unknown;
}

export interface Change {
  path: string;
  from: unknown;
  to: unknown;
}

export const ENTITY_TYPES = ["Product", "Order", "Refund", "CustomizationRequest", "FeatureFlag"] as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function diffValues(before: unknown, after: unknown, path = ""): Change[] {
  if (isObject(before) && isObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return keys.flatMap((key) => diffValues(before[key], after[key], path ? `${path}.${key}` : key));
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ path: path || "(value)", from: before, to: after }];
}

export const describeChanges = (before: unknown, after: unknown): Change[] => diffValues(before ?? {}, after ?? {});

const MONEY_KEY = /(price|fee|amount|total|delta)$/i;

export function formatChangeValue(path: string, value: unknown): string {
  if (value === undefined || value === null) return "—";
  const key = path.split(".").pop() ?? path;
  if (typeof value === "number" && Number.isInteger(value) && MONEY_KEY.test(key)) return formatInr(value);

  const text = typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

export function entityHref(type: string, id: string): string | null {
  const encoded = encodeURIComponent(id);
  if (type === "Order") return `/admin/orders/${encoded}`;
  if (type === "Product") return `/admin/products/${encoded}`;
  if (type === "CustomizationRequest") return `/admin/customizations/${encoded}`;
  return null;
}