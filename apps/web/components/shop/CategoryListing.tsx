import { SIZES } from "@repo/shared";
import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, apiFetch } from "../../lib/api-client";
import { SITE_URL, STORE_NAME } from "../../lib/site";
import type { StoreProduct } from "../../lib/store-types";
import type { CategoryNode, Paginated } from "../../lib/types";
import Navbar from "../layout/Navbar";
import ProductCard from "./ProductCard";

export type ListingSearchParams = { sub?: string; sort?: string; size?: string; min?: string; max?: string; page?: string };

const SORTS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];
const SIZE_OPTIONS = [
  { value: "", label: "All sizes" },
  ...SIZES.map((s) => ({ value: s, label: s === "FREE_SIZE" ? "Free size" : s })),
];
const PAGE_SIZE = 12;

const pageCls = "mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8";
const priceCls =
  "h-[42px] w-full rounded-lg border border-black/10 bg-white px-4 text-base placeholder:text-black/50 focus:border-black focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.618, delay },
});
const press = { whileHover: { y: -2 }, whileTap: { scale: 0.96 } };

const loadTree = () => apiFetch<CategoryNode[]>("/categories", { revalidate: 3600 });

const toPaise = (value?: string) => {
  const rupees = Number(value);
  return value && Number.isFinite(rupees) && rupees >= 0 ? Math.round(rupees * 100) : undefined;
};

function Chip({ href, active, label }: { href: string; active: boolean; label: string }) {
  const tone = active ? "bg-black font-semibold !text-white border-black" : "bg-white text-black border-black/10";

  return (
    <motion.div className="shrink-0" {...press}>
      <Link href={href} className={`block whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors sm:px-5 sm:py-2 ${tone}`}>
        {label}
      </Link>
    </motion.div>
  );
}

type DropdownOption = { href: string; label: string; active: boolean };
  
function Dropdown({ label, options }: { label: string; options: DropdownOption[] }) {
  const current = options.find((o) => o.active)?.label ?? label;

  return (
    <details name="filter" className="group relative">
      <style>{"@keyframes drop { from { opacity: 0; transform: translateY(-8px); } }"}</style>
      <summary aria-label={`${label}: ${current}`} className="flex h-[42px] cursor-pointer list-none items-center justify-between gap-[16px] rounded-full border border-black/10 bg-white px-4 text-base transition-colors hover:border-black focus:outline-none focus-visible:border-black [&::-webkit-details-marker]:hidden">
        <span className="truncate">{current}</span>
        <svg className="h-4 w-4 shrink-0 transition-transform duration-300 group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </summary>
      <ul className="absolute left-0 top-full z-30 mt-2 flex w-max min-w-full animate-[drop_0.25s_ease-out] list-none flex-col gap-1 rounded-2xl border border-black/10 bg-white p-2 shadow-[0_8px_32px_rgba(0,0,0,0.12)] motion-reduce:animate-none">
        {options.map((option) => (
          <li key={option.label}>
            <Link href={option.href} scroll={false} aria-current={option.active ? "true" : undefined} className={`block rounded-full px-4 py-2 text-base transition-colors ${option.active ? "bg-black font-semibold !text-white" : "text-black hover:bg-black/5"}`}>
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PageLink({ href, disabled, label }: { href: string; disabled: boolean; label: string }) {
  if (disabled) return <span className="text-black/30">{label}</span>;

  return (
    <Link href={href} className="text-black underline-offset-4 hover:underline">
      {label}
    </Link>
  );
}

export async function categoryMetadata(slug: string): Promise<Metadata> {
  const category = await loadTree()
    .then((tree) => tree.find((c) => c.slug === slug))
    .catch(() => undefined);

  if (!category) return { title: STORE_NAME };

  return {
    title: `${category.name} · ${STORE_NAME}`,
    description: `Shop ${category.name} at ${STORE_NAME}.`,
    alternates: { canonical: `${SITE_URL}/${slug}` },
  };
}

export default async function CategoryListing({ slug, searchParams: sp }: { slug: string; searchParams: ListingSearchParams }) {
  let tree: CategoryNode[];
  try {
    tree = await loadTree();
  } catch (err) {
    return (
      <main className={pageCls}>
        <p role="alert">{err instanceof ApiError ? err.message : "We could not load this page. Please try again."}</p>
      </main>
    );
  }

  const category = tree.find((c) => c.slug === slug);
  if (!category) notFound();

  const sub = category.children.find((c) => c.slug === sp.sub);
  const sort = SORTS.find((s) => s.value === sp.sort)?.value ?? "newest";
  const size = SIZES.find((s) => s === sp.size);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  let minPrice = toPaise(sp.min);
  let maxPrice = toPaise(sp.max);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }

  function href(next: { sub?: string; sort?: string; size?: string; min?: string; max?: string; page?: number } = {}) {
    const merged = { sub: sub?.slug, sort, size, min: sp.min, max: sp.max, page: 1, ...next };
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(merged)) {
      const isDefault = (key === "sort" && value === "newest") || (key === "page" && value === 1);
      if (value && !isDefault) params.set(key, String(value));
    }

    const query = params.toString();
    return query ? `/${slug}?${query}` : `/${slug}`;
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
  const title = sub?.name ?? category.name;
  const formKey = href({ page });

  return (
    <main className={pageCls}>
      <Navbar theme="dark" />

      <MotionConfig reducedMotion="user">
        <motion.div key={title} className="flex flex-col gap-[10px]" {...fade()}>
          <h1 className="break-words font-linden text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]">{title}</h1>
          {products && <p className="text-base lg:text-[1.272rem]">{products.total} product(s)</p>}
        </motion.div>

        {category.children.length > 0 && (
          <motion.div className="mt-[26px] flex flex-wrap gap-[10px]" {...fade(0.1)}>
            <Chip href={href({ sub: undefined })} active={!sub} label={`All ${category.name}`} />
            {category.children.map((child) => (
              <Chip key={child.id} href={href({ sub: child.slug })} active={sub?.id === child.id} label={child.name} />
            ))}
          </motion.div>
        )}

        {/* relative z-20 keeps the open dropdown above the animated product cards */}
        <motion.div className="relative z-20 mt-[42px]" {...fade(0.2)}>
          <form key={formKey} method="get" action={`/${slug}`} className="grid grid-cols-2 items-center gap-[16px] md:flex md:flex-wrap">
            {sub && <input type="hidden" name="sub" value={sub.slug} />}
            {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
            {size && <input type="hidden" name="size" value={size} />}

            <div className="col-span-2 md:w-[220px]">
              <Dropdown label="Sort by" options={SORTS.map((s) => ({ label: s.label, active: s.value === sort, href: href({ sort: s.value }) }))} />
            </div>
            <div className="col-span-2 md:w-[178px]">
              <Dropdown label="Size" options={SIZE_OPTIONS.map((s) => ({ label: s.label, active: s.value === (size ?? ""), href: href({ size: s.value }) }))} />
            </div>

            <input type="number" name="min" min={0} defaultValue={sp.min} placeholder="Min ₹" aria-label="Minimum price in rupees" className={`${priceCls} md:w-[110px]`} />
            <input type="number" name="max" min={0} defaultValue={sp.max} placeholder="Max ₹" aria-label="Maximum price in rupees" className={`${priceCls} md:w-[110px]`} />

            <motion.div className="col-span-2" {...press}>
              <button type="submit" className="h-[42px] w-full rounded-lg bg-black px-[42px] text-base font-semibold text-white transition-colors hover:bg-black/80">
                Apply
              </button>
            </motion.div>

            {filtered && (
              <Link href={href({ sort: "newest", size: undefined, min: undefined, max: undefined })} className="col-span-2 text-center text-base font-semibold underline underline-offset-4">
                Clear
              </Link>
            )}
          </form>
        </motion.div>

        {error && (
          <p role="alert" className="mt-[26px] text-base font-semibold">
            {error}
          </p>
        )}

        {products?.items.length === 0 && (
          <motion.p className="mt-[68px] text-center text-base text-black/60 lg:text-[1.272rem]" {...fade(0.3)}>
            No products match these filters.
          </motion.p>
        )}

        {products && products.items.length > 0 && (
          <ul key={formKey} className="mt-[42px] grid list-none grid-cols-2 gap-[10px] p-0 md:grid-cols-3 md:gap-[26px] xl:grid-cols-4">
            {products.items.map((product, index) => (
              <motion.li key={product.id} className="min-w-0" {...fade()} transition={{ duration: 0.42, delay: index * 0.06 }} whileHover={{ y: -6 }}>
                <ProductCard product={product} />
              </motion.li>
            ))}
          </ul>
        )}

        {products && products.totalPages > 1 && (
          <div className="mt-[68px] flex flex-wrap items-center justify-center gap-[26px] text-base">
            <PageLink href={href({ page: products.page - 1 })} disabled={products.page <= 1} label="← Previous" />
            <span className="font-semibold">
              Page {products.page} of {products.totalPages}
            </span>
            <PageLink href={href({ page: products.page + 1 })} disabled={products.page >= products.totalPages} label="Next →" />
          </div>
        )}
      </MotionConfig>
    </main>
  );
}