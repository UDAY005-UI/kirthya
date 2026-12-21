export interface StoreVariant {
  id: string;
  size: string;
  inStock: boolean;
  priceDelta: number;
  unitPrice: number;
  isActive: boolean;
}

export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: { id: string; name: string; slug: string; parentId: string | null };
  basePrice: number;
  priceFrom: number;
  isCustomizable: boolean;
  isReturnable: boolean;
  isReplaceable: boolean;
  returnWindowDays: number;
  fulfillmentType: "READY_STOCK" | "MADE_TO_ORDER";
  leadTimeDays: number;
  sizeChart: unknown;
  images: { publicId: string; alt: string | null; sortOrder: number }[];
  variants: StoreVariant[];
  createdAt: string;
}