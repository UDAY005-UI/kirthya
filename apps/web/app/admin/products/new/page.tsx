import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import Link from "next/link";
import ProductForm from "../../../../components/admin/ProductForm";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { emptyValues } from "../../../../lib/product-form";
import type { CategoryNode } from "../../../../lib/types";

export default async function NewProductPage() {
  let categories: CategoryNode[] = [];
  let error: string | null = null;

  try {
    categories = await serverApi<CategoryNode[]>("/categories");
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load categories";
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
          <h1 className="font-[family-name:var(--font-joan)] text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]">Add product</h1>
          <Link href="/admin/products" className="text-base font-semibold underline underline-offset-4">
            ← Back to products
          </Link>
        </motion.div>
      </MotionConfig>

      <div className="mt-[42px]">
        {error ? (
          <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            {error}
          </p>
        ) : (
          <ProductForm mode="create" categories={categories} initial={emptyValues()} />
        )}
      </div>
    </div>
  );
}