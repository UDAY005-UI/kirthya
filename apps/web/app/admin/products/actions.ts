"use server";

import { randomBytes } from "node:crypto";
import { productSchema, type ProductInput } from "@repo/shared";
import { revalidatePath } from "next/cache";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { withSlugSuffix } from "../../../lib/product-form";
import type { SignedUpload } from "../../../lib/types";

export interface ActionResult {
  ok: boolean;
  error?: string;
  id?: string;
}

function messageOf(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  const first = Array.isArray(err.details) ? (err.details[0] as { path?: string; message?: string } | undefined) : undefined;
  return first?.message ? `${err.message}: ${first.path ? `${first.path} ` : ""}${first.message}` : err.message;
}

export async function archiveProduct(id: string): Promise<ActionResult> {
  try {
    await serverApi(`/admin/products/${encodeURIComponent(id)}`, { method: "DELETE" });
    revalidatePath("/admin/products");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not archive the product") };
  }
}

export async function createProduct(input: unknown): Promise<ActionResult> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid product" };

  let candidate: ProductInput = parsed.data;
  for (let attempt = 0; ; attempt++) {
    try {
      const created = await serverApi<{ id: string }>("/admin/products", { method: "POST", body: candidate });
      revalidatePath("/admin/products");
      return { ok: true, id: created.id };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && attempt < 2) {
        candidate = withSlugSuffix(parsed.data, randomBytes(2).toString("hex"));
        continue;
      }
      return { ok: false, error: messageOf(err, "Could not create the product") };
    }
  }
}

export async function updateProduct(id: string, input: unknown): Promise<ActionResult> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid product" };

  try {
    await serverApi(`/admin/products/${encodeURIComponent(id)}`, { method: "PUT", body: parsed.data });
    revalidatePath("/admin/products");
    revalidatePath(`/admin/products/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not save the product") };
  }
}

export async function signImageUpload(): Promise<{ ok: true; signed: SignedUpload } | { ok: false; error: string }> {
  try {
    const signed = await serverApi<SignedUpload>("/admin/media/sign", { method: "POST", body: { purpose: "product" } });
    return { ok: true, signed };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not prepare the upload") };
  }
}