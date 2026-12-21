import Link from "next/link";
import { notFound } from "next/navigation";
import ProductForm from "../../../../components/admin/ProductForm";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { valuesFromProduct } from "../../../../lib/product-form";
import type { AdminProduct, CategoryNode } from "../../../../lib/types";
import styles from "../../admin.module.css";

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
    <>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{product ? `Edit: ${product.name}` : "Edit product"}</h1>
          {product?.isArchived && (
            <span className={styles.muted}>This product is archived, so it stays hidden from the store even if you save changes.</span>
          )}
        </div>
        <Link href="/admin/products">← Back to products</Link>
      </div>
      {error || !product ? (
        <p role="alert" className={styles.error}>
          {error ?? "Could not load the product"}
        </p>
      ) : (
        <ProductForm mode="edit" productId={product.id} categories={categories} initial={valuesFromProduct(product)} />
      )}
    </>
  );
}