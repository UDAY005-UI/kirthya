import Link from "next/link";
import ProductForm from "../../../../components/admin/ProductForm";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { emptyValues } from "../../../../lib/product-form";
import type { CategoryNode } from "../../../../lib/types";
import styles from "../../admin.module.css";

export default async function NewProductPage() {
  let categories: CategoryNode[] = [];
  let error: string | null = null;

  try {
    categories = await serverApi<CategoryNode[]>("/categories");
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load categories";
  }

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Add product</h1>
        <Link href="/admin/products">← Back to products</Link>
      </div>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : (
        <ProductForm mode="create" categories={categories} initial={emptyValues()} />
      )}
    </>
  );
}