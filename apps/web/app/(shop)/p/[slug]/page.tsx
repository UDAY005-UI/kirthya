import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductGallery, { type GalleryImage } from "../../../../components/shop/ProductGallery";
import ProductPurchase from "../../../../components/shop/ProductPurchase";
import RelatedProducts, { type RelatedItem } from "../../../../components/shop/RelatedProducts";
import { ApiError, apiFetch } from "../../../../lib/api-client";
import { cloudinaryImage } from "../../../../lib/format";
import { SITE_URL, STORE_NAME } from "../../../../lib/site";
import type { StoreProduct } from "../../../../lib/store-types";

const RELATED_ITEMS: RelatedItem[] = [
  {
    id: 1,
    name: "THE GLAM",
    price: "8,500",
    fabric: "SILK BLEND",
    image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016412/image_5_vwfzwv.png",
    href: "/shop",
  },
  {
    id: 2,
    name: "THE ELEGANCE",
    price: "9,200",
    fabric: "GEORGETTE",
    image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016411/image_10_fcaddp.png",
    href: "/shop",
  },
  {
    id: 3,
    name: "THE GLAM",
    price: "8,500",
    fabric: "SILK BLEND",
    image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016410/image_8_fgxmko.png",
    href: "/shop",
  },
  {
    id: 4,
    name: "THE SERENE",
    price: "7,800",
    fabric: "CHIFFON",
    image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016410/image_8_fgxmko.png",
    href: "/shop",
  },
  {
    id: 5,
    name: "THE ROYALE",
    price: "10,500",
    fabric: "SILK",
    image: "https://res.cloudinary.com/dthpzuhja/image/upload/v1797016411/image_10_fcaddp.png",
    href: "/shop",
  },
];

async function getProduct(slug: string): Promise<StoreProduct | null> {
  try {
    return await apiFetch<StoreProduct>(`/products/${encodeURIComponent(slug)}`, { revalidate: 60 });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

const imageUrls = (p: StoreProduct, width = 1200): string[] =>
  p.images.flatMap((i) => {
    const url = cloudinaryImage(i.publicId, width);
    return url ? [url] : [];
  });

const shortDescription = (p: StoreProduct): string => (p.description ?? `Buy ${p.name} at ${STORE_NAME}.`).replace(/\s+/g, " ").slice(0, 160);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const product = await getProduct(slug);
    if (!product) return { title: `Product not found · ${STORE_NAME}` };
    return {
      title: `${product.name} · ${STORE_NAME}`,
      description: shortDescription(product),
      alternates: { canonical: `${SITE_URL}/p/${product.slug}` },
      openGraph: { title: product.name, description: shortDescription(product), images: imageUrls(product, 1200).slice(0, 1) },
    };
  } catch {
    return { title: `Product · ${STORE_NAME}` };
  }
}

const rupees = (paise: number): string => (paise / 100).toFixed(2);

function productJsonLd(p: StoreProduct): Record<string, unknown> {
  const active = p.variants.filter((v) => v.isActive);
  const prices = active.map((v) => v.unitPrice);
  const low = prices.length ? Math.min(...prices) : p.priceFrom;
  const high = prices.length ? Math.max(...prices) : p.priceFrom;
  const url = `${SITE_URL}/p/${p.slug}`;
  const availability = active.some((v) => v.inStock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: shortDescription(p),
    image: imageUrls(p),
    category: p.category.name,
    brand: { "@type": "Brand", name: STORE_NAME },
    url,
    offers:
      low === high
        ? { "@type": "Offer", url, priceCurrency: "INR", price: rupees(low), availability }
        : { "@type": "AggregateOffer", url, priceCurrency: "INR", lowPrice: rupees(low), highPrice: rupees(high), offerCount: active.length, availability },
  };
}

function parseSizeChart(raw: unknown): { unit?: string; headers: string[]; rows: string[][] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { unit, headers, rows } = raw as { unit?: unknown; headers?: unknown; rows?: unknown };
  const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number");
  if (!isStrings(headers) || !Array.isArray(rows) || !rows.every(isStrings)) return null;
  return { unit: typeof unit === "string" ? unit : undefined, headers: headers.map(String), rows: rows.map((r) => r.map(String)) };
}

const sectionLabel = "mb-2.5 text-[10px] font-bold uppercase tracking-[0.18em]";
const table = "w-full border-collapse text-[11px] uppercase tracking-[0.12em]";
const cell = "border border-[#292929]/35 px-3 py-2 text-left font-normal";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 32 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.9, delay, ease: EASE },
});

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  const chart = parseSizeChart(product.sizeChart);
  const gallery = product.images.flatMap((i): GalleryImage[] => {
    const src = cloudinaryImage(i.publicId, 900, 1200);
    if (!src) return [];
    return [{ src, thumb: cloudinaryImage(i.publicId, 160, 213) ?? src, alt: i.alt ?? product.name }];
  });
  const jsonLd = JSON.stringify(productJsonLd(product)).replace(/</g, "\\u003c");

  const specs: [string, string][] = [["Category", product.category.name]];
  if (product.fulfillmentType === "MADE_TO_ORDER") specs.push(["Delivery", `Made to order, ready in about ${product.leadTimeDays} days`]);

  return (
    <main className="bg-[#EBE9DF] text-[#292929]">
      <div className="mx-auto grid max-w-300 grid-cols-1 gap-8 px-4 pb-8 pt-36 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] md:items-start md:gap-12 md:px-8 md:pb-16">
        <ProductGallery images={gallery} />

        <div className="flex min-w-0 flex-col gap-[22px]">
          <motion.h1 {...fadeUp(0.1)} className="font-linden m-0 text-[15px] font-semibold uppercase leading-[1.7] tracking-[0.14em]">
            {product.name}
          </motion.h1>

          <motion.div {...fadeUp(0.25)}>
            <ProductPurchase product={product} />
          </motion.div>

          {product.description && (
            <motion.section {...fadeUp(0.4)}>
              <h2 className={sectionLabel}>Product description</h2>
              <p className="font-yaldevi m-0 whitespace-pre-line text-xs leading-[1.9] tracking-[0.06em]">{product.description}</p>
            </motion.section>
          )}

          <motion.section {...fadeUp(0.5)}>
            <h2 className={sectionLabel}>Specifications</h2>
            <table className={table}>
              <tbody>
                {specs.map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row" className={`${cell} w-2/5`}>
                      {label}
                    </th>
                    <td className={cell}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.section>

          {chart && (
            <motion.section {...fadeUp(0.1)} id="size-chart">
              <h2 className={sectionLabel}>Size chart{chart.unit ? ` (${chart.unit})` : ""}</h2>
              <div className="overflow-x-auto">
                <table className={table}>
                  <thead>
                    <tr>
                      {chart.headers.map((h) => (
                        <th key={h} className={cell}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {chart.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cellValue, j) => (
                          <td key={j} className={cell}>
                            {cellValue}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}
        </div>
      </div>

      <div className="-mb-8 bg-[#4a4f34]">
        <RelatedProducts items={RELATED_ITEMS} />
      </div>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
    </main>
  );
}