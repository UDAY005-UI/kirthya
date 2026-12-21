import type { MetadataRoute } from "next";
import { apiFetch } from "../lib/api-client";
import { SITE_URL } from "../lib/site";
import type { StoreProduct } from "../lib/store-types";
import type { CategoryNode, Paginated } from "../lib/types";

export const revalidate = 3600;

const MAX_PAGES = 50;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [{ url: SITE_URL, changeFrequency: "weekly", priority: 1 }];

  try {
    const tree = await apiFetch<CategoryNode[]>("/categories", { revalidate });
    for (const category of tree) {
      entries.push({ url: `${SITE_URL}/${category.slug}`, changeFrequency: "daily", priority: 0.8 });
    }

    for (let page = 1; page <= MAX_PAGES; page++) {
      const result = await apiFetch<Paginated<StoreProduct>>("/products", { query: { page, limit: 48 }, revalidate });
      for (const p of result.items) {
        entries.push({ url: `${SITE_URL}/p/${p.slug}`, lastModified: new Date(p.createdAt), changeFrequency: "weekly", priority: 0.6 });
      }
      if (page >= result.totalPages) break;
    }
  } catch {
  }
  return entries;
}