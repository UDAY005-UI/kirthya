import "dotenv/config";
import { createPrismaClient } from "../src/index.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const prisma = createPrismaClient(url);

type CategorySeed = {
  name: string;
  slug: string;
  children: { name: string; slug: string }[];
};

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
  {
    name: "Bridal Collection",
    slug: "bridal-collection",
    children: [],
  },
  {
    name: "Signature Collection",
    slug: "signature-collection",
    children: [],
  },
];

async function seedCategories(): Promise<void> {
  let categoryCount = 0;

  for (const [i, parent] of categories.entries()) {
    const parentCategory = await prisma.category.upsert({
      where: { slug: parent.slug },
      update: {
        name: parent.name,
        sortOrder: i,
        parentId: null,
      },
      create: {
        name: parent.name,
        slug: parent.slug,
        sortOrder: i,
      },
    });

    categoryCount++;

    for (const [j, child] of parent.children.entries()) {
      await prisma.category.upsert({
        where: { slug: child.slug },
        update: {
          name: child.name,
          sortOrder: j,
          parentId: parentCategory.id,
        },
        create: {
          name: child.name,
          slug: child.slug,
          sortOrder: j,
          parentId: parentCategory.id,
        },
      });

      categoryCount++;
    }
  }

  console.log(`Successfully seeded ${categoryCount} categories.`);
}

seedCategories()
  .catch((error) => {
    console.error("Category seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });