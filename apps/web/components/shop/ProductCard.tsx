import Link from "next/link";
import { cloudinaryImage } from "../../lib/format";
import type { StoreProduct } from "../../lib/store-types";
import PriceDisplay from "./PriceDisplay";

export default function ProductCard({ product }: { product: StoreProduct }) {
  const image = product.images[0];
  const src = image ? cloudinaryImage(image.publicId, 480, 640) : null;

  const prices = product.variants.filter((v) => v.isActive).map((v) => v.unitPrice);
  const lowest = prices.length > 0 ? Math.min(...prices) : product.priceFrom;
  const varies = prices.length > 0 && Math.max(...prices) !== lowest;
  const soldOut = product.variants.length > 0 && product.variants.every((v) => !v.inStock);

  return (
    <Link
      href={`/p/${product.slug}`}
      className="border border-white/20 shadow-xl"
      style={{
        position: "relative",
        display: "block",
        width: "100%",
        minWidth: 0,
        aspectRatio: "7 / 10",
        overflow: "hidden",
        borderRadius: "24px",
        color: "#EBE9DF",
      }}
    >
      {src && (
        <div
          className="bg-cover bg-center blur-sm"
          style={{ position: "absolute", inset: 0, transform: "scale(1.1)", backgroundImage: `url("${src}")` }}
        />
      )}

      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          height: "100%",
          width: "100%",
          padding: "8%",
          boxSizing: "border-box",
        }}
      >
        <div style={{ position: "relative", width: "100%", height: "70%", flexShrink: 0, overflow: "hidden", borderRadius: "12px" }}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={image?.alt ?? product.name}
              loading="lazy"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", maxWidth: "none" }}
            />
          ) : (
            <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.1)" }} />
          )}
        </div>

        <h3
          className="font-joan"
          style={{
            margin: "8px 0 0",
            textAlign: "center",
            color: "#EBE9DF",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            fontSize: "clamp(13px, 1.5vw, 22px)",
            letterSpacing: "0.12em",
            fontWeight: 400,
          }}
        >
          {product.name}
        </h3>

        <div
          className="font-yaldevi font-light"
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "4px",
            whiteSpace: "nowrap",
            color: "#EBE9DF",
            fontSize: "clamp(10px, 1vw, 13px)",
            letterSpacing: "0.08em",
          }}
        >
          <PriceDisplay paise={lowest} prefix={varies ? "From" : undefined} />

          {soldOut ? (
            <span>Out of stock</span>
          ) : product.fulfillmentType === "MADE_TO_ORDER" ? (
            <span>Made to order</span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}