import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import Link from "next/link";
import ArchiveButton from "../../../components/admin/ArchiveButton";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { cloudinaryThumb, formatInr } from "../../../lib/format";
import type { AdminProduct, CategoryNode, Paginated } from "../../../lib/types";

const STATUSES = ["all", "active", "inactive", "archived"] as const;
const SORTS = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
] as const;
const SORT_VALUES = SORTS.map(([value]) => value);
const PAGE_SIZE = 20;

const titleCls = "font-[family-name:var(--font-joan)] text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]";
const cardCls = "rounded-2xl border border-black/10 bg-white";
const cellCls = "px-4 py-3";
const pillCls = "rounded-full px-[26px] py-2 text-sm font-semibold";
const inputCls = "rounded-full border border-black/10 bg-white px-4 py-2 text-base";
const linkCls = "text-base font-semibold underline underline-offset-4";
const selectCls = `${inputCls} w-full appearance-none pr-12`;
const badgeCls = "inline-block rounded-full border px-3 py-1 text-sm";

function chipCls(active: boolean) {
  return `rounded-full px-[26px] py-2 text-sm ${active ? "bg-black font-semibold !text-white" : "bg-white font-light text-black"}`;
}

function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2">
      <path d="M5 8l5 5 5-5" />
    </svg>
  );
}

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

type SearchParams = { category?: string; q?: string; status?: string; sort?: string; page?: string };

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function totalStock(p: AdminProduct): number {
  return p.variants.filter((v) => v.isActive).reduce((sum, v) => sum + (v.stock ?? 0), 0);
}

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const category = sp.category?.trim() || undefined;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const status = pick(sp.status, STATUSES, "all");
  const sort = pick(sp.sort, SORT_VALUES, "newest");
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  type State = { category?: string; q?: string; status: string; sort: string; page: number };

  function href(next: Partial<State>): string {
    const merged: State = { category, q, status, sort, page: 1, ...next };
    const params = new URLSearchParams();
    if (merged.category) params.set("category", merged.category);
    if (merged.q) params.set("q", merged.q);
    if (merged.status !== "all") params.set("status", merged.status);
    if (merged.sort !== "newest") params.set("sort", merged.sort);
    if (merged.page > 1) params.set("page", String(merged.page));
    const qs = params.toString();
    return `/admin/products${qs ? `?${qs}` : ""}`;
  }

  let categories: CategoryNode[] = [];
  let products: Paginated<AdminProduct> | null = null;
  let error: string | null = null;

  try {
    [categories, products] = await Promise.all([
      serverApi<CategoryNode[]>("/categories"),
      serverApi<Paginated<AdminProduct>>("/admin/products", {
        query: { category, q, status, sort, page, limit: PAGE_SIZE },
      }),
    ]);
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load products";
  }

  const parent =
    categories.find((c) => c.slug === category) ?? categories.find((c) => c.children.some((ch) => ch.slug === category));

  const filtered = Boolean(q) || status !== "all" || sort !== "newest";

  return (
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div className="flex flex-wrap items-end justify-between gap-[16px]" {...fade(0)}>
          <div>
            <h1 className={titleCls}>Products</h1>
            {products && <p className="mt-[10px] text-base text-black/60">{products.total} product(s)</p>}
          </div>
          <Link href="/admin/products/new" className={`${pillCls} bg-black !text-white`}>
            Add product
          </Link>
        </motion.div>

        <div className="mt-[26px] flex flex-wrap gap-[10px]">
          <Link href={href({ category: undefined })} className={chipCls(!category)}>
            All
          </Link>
          {categories.map((c) => (
            <Link key={c.id} href={href({ category: c.slug })} className={chipCls(parent?.slug === c.slug)}>
              {c.name}
            </Link>
          ))}
        </div>

        {parent && parent.children.length > 0 && (
          <div className="mt-[10px] flex flex-wrap gap-[10px]">
            <Link href={href({ category: parent.slug })} className={chipCls(category === parent.slug)}>
              All {parent.name}
            </Link>
            {parent.children.map((child) => (
              <Link key={child.id} href={href({ category: child.slug })} className={chipCls(category === child.slug)}>
                {child.name}
              </Link>
            ))}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            {error}
          </p>
        )}

        <motion.section aria-label="Product list" className={`${cardCls} mt-[42px] p-[26px]`} {...fade(0.1)}>
          <form key={`${q}-${status}-${sort}`} method="get" action="/admin/products" className="flex flex-wrap items-center gap-[10px]">
            {category && <input type="hidden" name="category" value={category} />}
            <input type="search" name="q" defaultValue={q ?? ""} placeholder="Search by name" aria-label="Search by name" className={`${inputCls} min-w-0 flex-1 basis-60`} />
            <span className="relative inline-flex">
              <select name="status" defaultValue={status} className={selectCls} aria-label="Status">
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>
              <Chevron />
            </span>
            <span className="relative inline-flex">
              <select name="sort" defaultValue={sort} className={selectCls} aria-label="Sort">
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <Chevron />
            </span>
            <button type="submit" className={`${pillCls} bg-black text-white`}>
              Apply
            </button>
            {filtered && (
              <Link href={href({ q: undefined, status: "all", sort: "newest" })} className={linkCls}>
                Clear
              </Link>
            )}
          </form>

          {products && products.items.length === 0 && (
            <p className="mt-[26px] text-base text-black/60">No products match these filters.</p>
          )}

          {products && products.items.length > 0 && (
            <div className="mt-[26px] overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-base">
                <thead>
                  <tr className="border-b border-black/10">
                    <th className={cellCls}><span className="sr-only">Image</span></th>
                    <th className={cellCls}>Name</th>
                    <th className={cellCls}>Category</th>
                    <th className={cellCls}>Base price</th>
                    <th className={cellCls}>Stock</th>
                    <th className={cellCls}>Status</th>
                    <th className={cellCls}><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {products.items.map((p) => {
                    const thumb = p.images[0] ? cloudinaryThumb(p.images[0].publicId) : null;
                    const stock = totalStock(p);
                    const archived = p.isArchived;
                    const badgeTone = archived
                      ? "border-transparent bg-black/5 text-black/60"
                      : p.isActive
                        ? "border-black bg-black text-white"
                        : "border-black/20 text-black/60";
                    return (
                      <tr key={p.id} className="border-b border-black/5">
                        <td className={cellCls}>
                          {thumb ? (
                            <img src={thumb} alt={p.images[0]?.alt ?? p.name} className="h-12 w-12 max-w-none rounded-lg object-cover" width={48} height={48} />
                          ) : (
                            <div className="h-12 w-12 rounded-lg bg-black/5" />
                          )}
                        </td>
                        <td className={cellCls}>
                          <Link href={`/admin/products/${p.id}`} className="font-medium hover:underline">
                            {p.name}
                          </Link>
                          {p.fulfillmentType === "MADE_TO_ORDER" && <div className="text-sm text-black/60">Made to order</div>}
                        </td>
                        <td className={cellCls}>{p.category.name}</td>
                        <td className={cellCls}>{formatInr(p.basePrice)}</td>
                        <td className={`${cellCls} ${stock === 0 ? "text-red-800" : ""}`}>{stock === 0 ? "Out of stock" : stock}</td>
                        <td className={cellCls}>
                          <span className={`${badgeCls} ${badgeTone}`}>{archived ? "Archived" : p.isActive ? "Active" : "Inactive"}</span>
                        </td>
                        <td className={cellCls}>
                          <div className="flex items-center justify-end gap-[16px]">
                            <Link href={`/admin/products/${p.id}`} className={linkCls}>
                              Edit
                            </Link>
                            {!archived && <ArchiveButton id={p.id} name={p.name} />}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {products && products.totalPages > 1 && (
            <div className="mt-[26px] flex flex-wrap items-center justify-between gap-[16px]">
              {products.page > 1 ? (
                <Link href={href({ page: products.page - 1 })} className={linkCls}>← Previous</Link>
              ) : (
                <span className="text-base text-black/60">← Previous</span>
              )}
              <span className="text-sm text-black/60">
                Page {products.page} of {products.totalPages}
              </span>
              {products.page < products.totalPages ? (
                <Link href={href({ page: products.page + 1 })} className={linkCls}>Next →</Link>
              ) : (
                <span className="text-base text-black/60">Next →</span>
              )}
            </div>
          )}
        </motion.section>
      </MotionConfig>
    </div>
  );
}