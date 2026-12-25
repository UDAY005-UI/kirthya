import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import Link from "next/link";
import { notFound } from "next/navigation";
import ProductForm from "../../../../components/admin/ProductForm";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { valuesFromProduct } from "../../../../lib/product-form";
import type { AdminProduct, CategoryNode } from "../../../../lib/types";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let categories: CategoryNode[] = [];
  let product: AdminProduct | null = null;
  let error: string | null = null;

  try {
    [categories, product] = await Promise.all([
      serverApi<CategoryNode[]>("/categories"),
      serverApi<AdminProduct>(`/admin/products/${encodeURIComponent(id)}`),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    error = err instanceof ApiError ? err.message : "Could not load the product";
  }

  return (
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div
          className="flex flex-wrap items-end justify-between gap-[16px]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.618 }}
        >
          <div className="flex min-w-0 flex-col gap-[10px]">
            <h1 className="break-words font-[family-name:var(--font-joan)] text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]">
              {product ? `Edit: ${product.name}` : "Edit product"}
            </h1>
            {product?.isArchived && (
              <span className="text-base text-black/60">
                This product is archived, so it stays hidden from the store even if you save changes.
              </span>
            )}
          </div>
          <Link href="/admin/products" className="text-base font-semibold underline underline-offset-4">
            ← Back to products
          </Link>
        </motion.div>
      </MotionConfig>

      <div className="mt-[42px]">
        {error || !product ? (
          <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            {error ?? "Could not load the product"}
          </p>
        ) : (
          <ProductForm mode="edit" productId={product.id} categories={categories} initial={valuesFromProduct(product)} />
        )}
      </div>
    </div>
  );
}