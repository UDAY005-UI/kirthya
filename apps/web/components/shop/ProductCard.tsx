import { Mooli } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { cloudinaryImage } from "../../lib/format";
import type { StoreProduct } from "../../lib/store-types";
import PriceDisplay from "./PriceDisplay";

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

export default function ProductCard({ product }: { product: StoreProduct }) {
  const image = product.images[0];
  const src = image ? cloudinaryImage(image.publicId, 480, 640) : null;

  const prices = product.variants.filter((v) => v.isActive).map((v) => v.unitPrice);
  const lowest = prices.length > 0 ? Math.min(...prices) : product.priceFrom;
  const varies = prices.length > 0 && Math.max(...prices) !== lowest;
  const soldOut = product.variants.length > 0 && product.variants.every((v) => !v.inStock);
  const status = soldOut ? "Out of stock" : product.fulfillmentType === "MADE_TO_ORDER" ? "Made to order" : null;

  const { fabric } = product as StoreProduct & { fabric?: string | null };

  return (
    <Link
      href={`/p/${product.slug}`}
      className="relative flex aspect-[7/12] w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-black/5 bg-[#FAF9F5] p-[8%] text-[#292929] shadow-[0_14px_34px_rgba(41,41,41,0.18)]"
    >
      <div className="relative min-h-0 w-full flex-1 overflow-hidden rounded-xl bg-[#EBE9DF]">
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={image?.alt ?? product.name} loading="lazy" className="absolute inset-0 h-full w-full max-w-none object-cover" />
        )}
      </div>

      <h3 className="mt-3 truncate text-center font-linden text-[clamp(13px,1.5vw,22px)] font-normal tracking-[0.12em]">
        {product.name}
      </h3>

      <div className="mt-3 flex items-center justify-between gap-1 whitespace-nowrap font-[family-name:var(--yaldevi-font)] text-[12px] font-light tracking-[1.2px]">
        <PriceDisplay paise={lowest} prefix={varies ? "From" : undefined} />

        <span className="flex min-w-0 items-center gap-2">
          <Image src="/fabric-2.png" alt="" width={24} height={24} className="h-6 w-6 shrink-0 object-contain" />
          <span className="truncate">{soldOut ? status : fabric || status}</span>
        </span>
      </div>

      <span className={`${mooli.className} mt-4 flex w-full shrink-0 items-center justify-center gap-2 rounded-3xl bg-[#42452F] py-1.5 text-xs text-[#FAF9F5] sm:py-2 sm:text-sm`}>
        Buy Now
        <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FAF9F5] text-[#42452F] sm:h-6 sm:w-6">
          <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14m-6-6 6 6-6 6" />
          </svg>
        </span>
      </span>
    </Link>
  );
}