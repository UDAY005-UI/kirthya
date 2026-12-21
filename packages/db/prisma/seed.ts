import "dotenv/config";
import { createPrismaClient, FulfillmentType, Role, Size } from "../src/index.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const prisma = createPrismaClient(url);

const rupees = (r: number): number => r * 100; // paise

type CategorySeed = { name: string; slug: string; children: { name: string; slug: string }[] };

const categories: CategorySeed[] = [
  {
    name: "Ethnic Wear",
    slug: "ethnic-wear",
    children: [
      { name: "Suits", slug: "suits" },
      { name: "Sarees", slug: "sarees" },
      { name: "Lehengas", slug: "lehengas" },
      { name: "Co-ord Sets", slug: "co-ord-sets" },
      { name: "Corset Sets", slug: "corset-sets" },
    ],
  },
  {
    name: "Western Wear",
    slug: "western-wear",
    children: [
      { name: "Dresses", slug: "dresses" },
      { name: "Tops", slug: "tops" },
      { name: "Jumpsuits", slug: "jumpsuits" },
    ],
  },
  { name: "Bridal Collection", slug: "bridal-collection", children: [] },
  { name: "Signature Collection", slug: "signature-collection", children: [] },
];

type VariantSeed = { size: Size; stock: number; priceDelta: number };

type ProductSeed = {
  categorySlug: string;
  name: string;
  slug: string;
  description: string;
  basePrice: number;
  isCustomizable?: boolean;
  customizationFee?: number;
  isReturnable?: boolean;
  isReplaceable?: boolean;
  returnWindowDays?: number;
  fulfillmentType?: FulfillmentType;
  leadTimeDays?: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  hsnCode?: string;
  skuPrefix: string;
  variants: VariantSeed[];
};

const standardSizes = (stock: number): VariantSeed[] => [
  { size: Size.XS, stock, priceDelta: 0 },
  { size: Size.S, stock, priceDelta: 0 },
  { size: Size.M, stock, priceDelta: 0 },
  { size: Size.L, stock, priceDelta: 0 },
  { size: Size.XL, stock, priceDelta: rupees(2700) },
  { size: Size.XXL, stock, priceDelta: rupees(4500) },
];

const products: ProductSeed[] = [
  {
    categorySlug: "suits",
    name: "Ivory Chikankari Anarkali Suit",
    slug: "ivory-chikankari-anarkali-suit",
    description: "Hand-embroidered chikankari anarkali with dupatta.",
    basePrice: rupees(8999),
    weightGrams: 900,
    lengthCm: 35,
    widthCm: 28,
    heightCm: 6,
    hsnCode: "6204",
    skuPrefix: "SUIT-IVR",
    variants: standardSizes(10),
  },
  {
    categorySlug: "sarees",
    name: "Crimson Banarasi Silk Saree",
    slug: "crimson-banarasi-silk-saree",
    description: "Pure Banarasi silk with zari border and unstitched blouse piece.",
    basePrice: rupees(14999),
    isReplaceable: false,
    weightGrams: 1100,
    lengthCm: 38,
    widthCm: 30,
    heightCm: 8,
    hsnCode: "5007",
    skuPrefix: "SAR-CRM",
    variants: [{ size: Size.FREE_SIZE, stock: 6, priceDelta: 0 }],
  },
  {
    categorySlug: "lehengas",
    name: "Blush Mirrorwork Lehenga",
    slug: "blush-mirrorwork-lehenga",
    description: "Mirrorwork lehenga set with blouse and net dupatta.",
    basePrice: rupees(24999),
    isCustomizable: true,
    customizationFee: rupees(3000),
    weightGrams: 2200,
    lengthCm: 45,
    widthCm: 35,
    heightCm: 12,
    hsnCode: "6204",
    skuPrefix: "LEH-BLS",
    variants: standardSizes(4),
  },
  {
    categorySlug: "co-ord-sets",
    name: "Sage Printed Co-ord Set",
    slug: "sage-printed-co-ord-set",
    description: "Cotton printed kurta and palazzo co-ord set.",
    basePrice: rupees(3499),
    weightGrams: 600,
    lengthCm: 32,
    widthCm: 26,
    heightCm: 5,
    hsnCode: "6204",
    skuPrefix: "COR-SAG",
    variants: standardSizes(20),
  },
  {
    categorySlug: "dresses",
    name: "Midnight Satin Slip Dress",
    slug: "midnight-satin-slip-dress",
    description: "Bias-cut satin midi dress.",
    basePrice: rupees(2999),
    weightGrams: 350,
    lengthCm: 30,
    widthCm: 22,
    heightCm: 4,
    hsnCode: "6204",
    skuPrefix: "DRS-MID",
    variants: standardSizes(15),
  },
  {
    categorySlug: "bridal-collection",
    name: "Maroon Zardozi Bridal Lehenga",
    slug: "maroon-zardozi-bridal-lehenga",
    description: "Made-to-order zardozi bridal lehenga with double dupatta.",
    basePrice: rupees(89999),
    isCustomizable: true,
    customizationFee: rupees(10000),
    isReturnable: false,
    isReplaceable: false,
    returnWindowDays: 0,
    fulfillmentType: FulfillmentType.MADE_TO_ORDER,
    leadTimeDays: 30,
    weightGrams: 4500,
    lengthCm: 55,
    widthCm: 45,
    heightCm: 18,
    hsnCode: "6204",
    skuPrefix: "BRD-MRN",
    variants: standardSizes(1),
  },
  {
    categorySlug: "signature-collection",
    name: "Signature Pearl Corset Set",
    slug: "signature-pearl-corset-set",
    description: "Pearl-embellished corset with flared skirt.",
    basePrice: rupees(18999),
    isCustomizable: true,
    customizationFee: rupees(2500),
    fulfillmentType: FulfillmentType.MADE_TO_ORDER,
    leadTimeDays: 14,
    weightGrams: 1300,
    lengthCm: 40,
    widthCm: 32,
    heightCm: 10,
    hsnCode: "6204",
    skuPrefix: "SIG-PRL",
    variants: standardSizes(3),
  },
];

async function seedCategories(): Promise<Map<string, string>> {
  const ids = new Map<string, string>();

  for (const [i, parent] of categories.entries()) {
    const p = await prisma.category.upsert({
      where: { slug: parent.slug },
      update: { name: parent.name, sortOrder: i, parentId: null },
      create: { name: parent.name, slug: parent.slug, sortOrder: i },
    });
    ids.set(p.slug, p.id);

    for (const [j, child] of parent.children.entries()) {
      const c = await prisma.category.upsert({
        where: { slug: child.slug },
        update: { name: child.name, sortOrder: j, parentId: p.id },
        create: { name: child.name, slug: child.slug, sortOrder: j, parentId: p.id },
      });
      ids.set(c.slug, c.id);
    }
  }

  return ids;
}

async function seedProducts(categoryIds: Map<string, string>): Promise<void> {
  for (const { categorySlug, skuPrefix, variants, ...data } of products) {
    const categoryId = categoryIds.get(categorySlug);
    if (!categoryId) throw new Error(`Unknown category: ${categorySlug}`);

    const product = await prisma.product.upsert({
      where: { slug: data.slug },
      update: { ...data, categoryId },
      create: { ...data, categoryId },
    });

    for (const v of variants) {
      const sku = `${skuPrefix}-${v.size}`;
      await prisma.productVariant.upsert({
        where: { sku },
        update: { stock: v.stock, priceDelta: v.priceDelta, isActive: true },
        create: { productId: product.id, size: v.size, sku, stock: v.stock, priceDelta: v.priceDelta },
      });
    }
  }
}

async function seedAdmin(): Promise<void> {
  const clerkId = process.env.SEED_ADMIN_CLERK_ID ?? "seed_admin";
  const email = process.env.SEED_ADMIN_EMAIL ?? "admin@example.com";

  await prisma.user.upsert({
    where: { clerkId },
    update: { role: Role.ADMIN, email },
    create: { clerkId, email, name: "Admin", role: Role.ADMIN },
  });
}

async function main(): Promise<void> {
  const categoryIds = await seedCategories();
  await seedProducts(categoryIds);
  await seedAdmin();
  console.log(`Seeded ${categoryIds.size} categories, ${products.length} products, 1 admin`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });