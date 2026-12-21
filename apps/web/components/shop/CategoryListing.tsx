import { SIZES } from "@repo/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, apiFetch } from "../../lib/api-client";
import { SITE_URL, STORE_NAME } from "../../lib/site";
import type { StoreProduct } from "../../lib/store-types";
import type { CategoryNode, Paginated } from "../../lib/types";
import ProductCard from "./ProductCard";
import Navbar from "../layout/Navbar";

export type ListingSearchParams = { sub?: string; sort?: string; size?: string; min?: string; max?: string; page?: string };

const SORTS = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
] as const;
const PAGE_SIZE = 12;

const pageCls = "mx-auto w-full max-w-7xl px-4 pb-8 pt-36 sm:px-6 lg:px-8";
const mutedCls = "text-sm text-neutral-500";
const inputCls =
  "h-11 rounded-lg border border-black/10 bg-white/40 px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-black focus:outline-none";
const selectCls = `${inputCls} appearance-none bg-no-repeat pr-10`;
const selectStyle = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8' fill='none'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%23171717' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
  backgroundPosition: "right 14px center",
  backgroundSize: "12px 8px",
} as const;

const loadTree = (): Promise<CategoryNode[]> => apiFetch<CategoryNode[]>("/categories", { revalidate: 3600 });

export async function categoryMetadata(slug: string): Promise<Metadata> {
  try {
    const category = (await loadTree()).find((c) => c.slug === slug);
    if (category) {
      return {
        title: `${category.name} · ${STORE_NAME}`,
        description: `Shop ${category.name} at ${STORE_NAME}.`,
        alternates: { canonical: `${SITE_URL}/${slug}` },
      };
    }
  } catch {
  }
  return { title: STORE_NAME };
}

export default async function CategoryListing({ slug, searchParams: sp }: { slug: string; searchParams: ListingSearchParams }) {
  let tree: CategoryNode[];
  try {
    tree = await loadTree();
  } catch (err) {
    return (
      <main className={pageCls}>
        <p role="alert" className="text-red-600">
          {err instanceof ApiError ? err.message : "We could not load this page. Please try again."}
        </p>
      </main>
    );
  }

  const category = tree.find((c) => c.slug === slug);
  if (!category) notFound();

  const path = `/${slug}`;
  const sub = category.children.find((c) => c.slug === sp.sub);
  const sort = SORTS.some(([v]) => v === sp.sort) ? (sp.sort as (typeof SORTS)[number][0]) : "newest";
  const size = (SIZES as readonly string[]).includes(sp.size ?? "") ? sp.size : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const toPaise = (v?: string): number | undefined => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
  };
  let minPrice = toPaise(sp.min);
  let maxPrice = toPaise(sp.max);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];

  type State = { sub?: string; sort: string; size?: string; min?: string; max?: string; page: number };
  function href(next: Partial<State>): string {
    const merged: State = { sub: sub?.slug, sort, size, min: sp.min, max: sp.max, page: 1, ...next };
    const params = new URLSearchParams();
    if (merged.sub) params.set("sub", merged.sub);
    if (merged.sort !== "newest") params.set("sort", merged.sort);
    if (merged.size) params.set("size", merged.size);
    if (merged.min) params.set("min", merged.min);
    if (merged.max) params.set("max", merged.max);
    if (merged.page > 1) params.set("page", String(merged.page));
    const qs = params.toString();
    return `${path}${qs ? `?${qs}` : ""}`;
  }

  let products: Paginated<StoreProduct> | null = null;
  let error: string | null = null;
  try {
    products = await apiFetch<Paginated<StoreProduct>>("/products", {
      query: { category: (sub ?? category).slug, sort, size, minPrice, maxPrice, page, limit: PAGE_SIZE },
      revalidate: 120,
    });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load products";
  }

  const filtered = Boolean(size) || minPrice !== undefined || maxPrice !== undefined || sort !== "newest";

  const chipCls = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors ${
      active ? "border-black bg-black !text-white" : "border-black/10 bg-white/40 text-neutral-900 hover:border-black/40"
    }`;

  return (
    <main className={pageCls}>
      <Navbar theme="dark"/>
      <h1 className="text-3xl font-normal text-neutral-900 sm:text-4xl">{sub ? sub.name : category.name}</h1>
      {products && <p className={`${mutedCls} mt-1`}>{products.total} product(s)</p>}

      {category.children.length > 0 && (
        <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <Link href={href({ sub: undefined })} className={chipCls(!sub)}>
            All {category.name}
          </Link>
          {category.children.map((child) => (
            <Link key={child.id} href={href({ sub: child.slug })} className={chipCls(sub?.id === child.id)}>
              {child.name}
            </Link>
          ))}
        </div>
      )}

      <form method="get" action={path} className="mt-5 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        {sub && <input type="hidden" name="sub" value={sub.slug} />}
        <select name="sort" defaultValue={sort} style={selectStyle} className={`${selectCls} col-span-2 sm:col-span-1`} aria-label="Sort by">
          {SORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select name="size" defaultValue={size ?? ""} style={selectStyle} className={`${selectCls} col-span-2 sm:col-span-1`} aria-label="Size">
          <option value="">All sizes</option>
          {SIZES.map((s) => (
            <option key={s} value={s}>
              {s === "FREE_SIZE" ? "Free size" : s}
            </option>
          ))}
        </select>
        <input type="number" name="min" min={0} defaultValue={sp.min ?? ""} placeholder="Min ₹" className={`${inputCls} w-full sm:w-28`} aria-label="Minimum price in rupees" />
        <input type="number" name="max" min={0} defaultValue={sp.max ?? ""} placeholder="Max ₹" className={`${inputCls} w-full sm:w-28`} aria-label="Maximum price in rupees" />
        <button type="submit" className="col-span-2 h-11 rounded-lg bg-black px-6 text-sm font-medium text-white sm:col-span-1">
          Apply
        </button>
        {filtered && (
          <Link href={href({ sort: "newest", size: undefined, min: undefined, max: undefined })} className="text-sm underline">
            Clear
          </Link>
        )}
      </form>

      {error && (
        <p role="alert" className="mt-6 text-red-600">
          {error}
        </p>
      )}

      {products && products.items.length === 0 && !error && <p className="mt-10 text-center text-neutral-500">No products match these filters.</p>}

      {products && products.items.length > 0 && (
        <ul
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 220px), 1fr))",
            gap: "20px",
            listStyle: "none",
            margin: "32px 0 0",
            padding: 0,
          }}
        >
          {products.items.map((p) => (
            <li key={p.id} style={{ minWidth: 0, display: "block" }}>
              <ProductCard product={p} />
            </li>
          ))}
        </ul>
      )}

      {products && products.totalPages > 1 && (
        <div className="mt-10 flex items-center justify-center gap-6 text-sm">
          {products.page > 1 ? (
            <Link href={href({ page: products.page - 1 })}>← Previous</Link>
          ) : (
            <span className={mutedCls}>← Previous</span>
          )}
          <span className={mutedCls}>
            Page {products.page} of {products.totalPages}
          </span>
          {products.page < products.totalPages ? (
            <Link href={href({ page: products.page + 1 })}>Next →</Link>
          ) : (
            <span className={mutedCls}>Next →</span>
          )}
        </div>
      )}
    </main>
  );
}