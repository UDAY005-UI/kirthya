import type { CustomizationStatus } from "@repo/shared";

export interface Customization {
  id: string;
  productId: string;
  product: { name: string; slug: string };
  status: CustomizationStatus;
  notes: string;
  images: string[];
  adminNotes: string | null;
  finalPrice: number | null;
  leadTime: number | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AdminCustomization extends Customization {
  user: { id: string; email: string; name: string | null; phone: string | null };
  decidedAt: string | null;
}

export const STATUS_LABEL: Record<CustomizationStatus, string> = {
  PENDING: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Not accepted",
  EXPIRED: "Expired",
};

export function isUsable(c: Pick<Customization, "status" | "finalPrice" | "expiresAt">, now: number = Date.now()): boolean {
  return c.status === "APPROVED" && c.finalPrice !== null && c.expiresAt !== null && Date.parse(c.expiresAt) > now;
}