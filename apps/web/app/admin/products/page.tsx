import Link from "next/link";
import ArchiveButton from "../../../components/admin/ArchiveButton";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { cloudinaryThumb, formatInr } from "../../../lib/format";
import type { AdminProduct, CategoryNode, Paginated } from "../../../lib/types";
import styles from "../admin.module.css";

const STATUSES = ["all", "active", "inactive", "archived"] as const;
const SORTS = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
] as const;
const SORT_VALUES = SORTS.map(([value]) => value);
const PAGE_SIZE = 20;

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
    <>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Products</h1>
          {products && <span className={styles.muted}>{products.total} product(s)</span>}
        </div>
        <Link href="/admin/products/new" className={styles.primaryButton}>
          Add product
        </Link>
      </div>

      <div className={styles.chips}>
        <Link href={href({ category: undefined })} className={`${styles.chip} ${!category ? styles.chipActive : ""}`}>
          All
        </Link>
        {categories.map((c) => (
          <Link
            key={c.id}
            href={href({ category: c.slug })}
            className={`${styles.chip} ${parent?.slug === c.slug ? styles.chipActive : ""}`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {parent && parent.children.length > 0 && (
        <div className={styles.chips}>
          <Link href={href({ category: parent.slug })} className={`${styles.chip} ${category === parent.slug ? styles.chipActive : ""}`}>
            All {parent.name}
          </Link>
          {parent.children.map((child) => (
            <Link
              key={child.id}
              href={href({ category: child.slug })}
              className={`${styles.chip} ${category === child.slug ? styles.chipActive : ""}`}
            >
              {child.name}
            </Link>
          ))}
        </div>
      )}

      <form method="get" action="/admin/products" className={styles.filterBar}>
        {category && <input type="hidden" name="category" value={category} />}
        <input type="search" name="q" defaultValue={q ?? ""} placeholder="Search by name" className={styles.input} />
        <select name="status" defaultValue={status} className={styles.input} aria-label="Status">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
        <select name="sort" defaultValue={sort} className={styles.input} aria-label="Sort">
          {SORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" className={styles.primaryButton}>
          Apply
        </button>
        {filtered && (
          <Link href={href({ q: undefined, status: "all", sort: "newest" })} className={styles.muted}>
            Clear
          </Link>
        )}
      </form>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {products && products.items.length === 0 && !error && (
        <p className={styles.empty}>No products match these filters.</p>
      )}

      {products && products.items.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th />
                <th>Name</th>
                <th>Category</th>
                <th>Base price</th>
                <th>Stock</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {products.items.map((p) => {
                const thumb = p.images[0] ? cloudinaryThumb(p.images[0].publicId) : null;
                const stock = totalStock(p);
                const archived = p.isArchived;
                return (
                  <tr key={p.id}>
                    <td>
                      {thumb ? (
                        <img src={thumb} alt={p.images[0]?.alt ?? p.name} className={styles.thumb} width={48} height={48} />
                      ) : (
                        <div className={styles.thumbEmpty} />
                      )}
                    </td>
                    <td>
                      <Link href={`/admin/products/${p.id}`}>{p.name}</Link>
                      {p.fulfillmentType === "MADE_TO_ORDER" && <div className={styles.muted}>Made to order</div>}
                    </td>
                    <td>{p.category.name}</td>
                    <td>{formatInr(p.basePrice)}</td>
                    <td className={stock === 0 ? styles.lowStock : undefined}>{stock === 0 ? "Out of stock" : stock}</td>
                    <td>
                      <span className={`${styles.badge} ${archived ? styles.badgeArchived : !p.isActive ? styles.badgeInactive : ""}`}>
                        {archived ? "Archived" : p.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <Link href={`/admin/products/${p.id}`}>Edit</Link>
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
        <div className={styles.pager}>
          {products.page > 1 ? <Link href={href({ page: products.page - 1 })}>← Previous</Link> : <span className={styles.muted}>← Previous</span>}
          <span className={styles.muted}>
            Page {products.page} of {products.totalPages}
          </span>
          {products.page < products.totalPages ? (
            <Link href={href({ page: products.page + 1 })}>Next →</Link>
          ) : (
            <span className={styles.muted}>Next →</span>
          )}
        </div>
      )}
    </>
  );
}