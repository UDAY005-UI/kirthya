export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  children: CategoryNode[];
}

export interface AdminProductVariant {
  id: string;
  size: string;
  sku?: string;
  stock?: number;
  inStock: boolean;
  priceDelta: number;
  unitPrice: number;
  isActive: boolean;
}

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: { id: string; name: string; slug: string; parentId: string | null };
  basePrice: number;
  isActive: boolean;
  isArchived: boolean;
  isCustomizable: boolean;
  customizationFee: number;
  isReturnable: boolean;
  isReplaceable: boolean;
  returnWindowDays: number;
  fulfillmentType: "READY_STOCK" | "MADE_TO_ORDER";
  leadTimeDays: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  hsnCode: string | null;
  images: { publicId: string; alt: string | null; sortOrder: number }[];
  variants: AdminProductVariant[];
  createdAt: string;
}

export interface SignedUpload {
  uploadUrl: string;
  fields: Record<string, string | number>;
  publicId: string;
  expiresInSeconds: number;
}