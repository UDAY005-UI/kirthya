import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyValues, emptyVariantRows, findParentId, slugify, suggestSku, validateProduct, type ProductFormValues } from "../../lib/product-form";
import { loadSizeDefaults, SIZE_DEFAULTS_KEY } from "../../lib/size-defaults";
import type { CategoryNode } from "../../lib/types";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  refresh: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  signImageUpload: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, back: mocks.back, refresh: mocks.refresh }) }));
vi.mock("../../app/admin/products/actions", () => ({
  createProduct: mocks.createProduct,
  updateProduct: mocks.updateProduct,
  signImageUpload: mocks.signImageUpload,
}));

import ProductForm from "./ProductForm";
import VariantMatrix from "./VariantMatrix";

const categories: CategoryNode[] = [
  { id: "c1", name: "Ethnic Wear", slug: "ethnic-wear", sortOrder: 0, children: [{ id: "c1a", name: "Sarees", slug: "sarees", sortOrder: 0, children: [] }] },
  { id: "c2", name: "Bridal Collection", slug: "bridal-collection", sortOrder: 1, children: [] },
];

function valid(over: Partial<ProductFormValues> = {}): ProductFormValues {
  const variants = emptyVariantRows().map((r) => (r.size === "M" ? { ...r, enabled: true, sku: "TST-M", stock: "5" } : r));
  return {
    ...emptyValues(),
    name: "Test Saree",
    slug: "test-saree",
    categoryId: "c1a",
    basePrice: "8999",
    weightGrams: "800",
    lengthCm: "30",
    widthCm: "25",
    heightCm: "5",
    variants,
    ...over,
  };
}

const withRow = (size: string, patch: object): ProductFormValues["variants"] =>
  emptyVariantRows().map((r) => (r.size === size ? { ...r, ...patch } : r));

const minimal = (over: Partial<ProductFormValues> = {}): ProductFormValues => ({
  ...emptyValues(),
  name: "Plain Kurta",
  categoryId: "c1a",
  basePrice: "1500",
  weightGrams: "400",
  variants: withRow("M", { enabled: true }),
  ...over,
});

describe("validateProduct", () => {
  it("accepts a complete form and converts rupees to paise, keeping only the sizes that are on", () => {
    const result = validateProduct(valid({ hsnCode: "6204" }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ name: "Test Saree", slug: "test-saree", basePrice: 899900, hsnCode: "6204", customizationFee: 0, leadTimeDays: 0, lengthCm: 30 });
    expect(result.data.variants).toEqual([{ size: "M", sku: "TST-M", stock: 5, priceDelta: 0, isActive: true }]);
  });

  it("turns each size's extra charge into paise", () => {
    const result = validateProduct(valid({ variants: withRow("XL", { enabled: true, sku: "TST-XL", stock: "2", priceDelta: "2700" }) }));

    expect(result.ok && result.data.variants[0]).toMatchObject({ size: "XL", priceDelta: 270000 });
  });

  it("asks only for the essentials: name, category, price, weight and one size", () => {
    const result = validateProduct({ ...emptyValues(), variants: emptyVariantRows() });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["basePrice", "categoryId", "name", "variants", "weightGrams"]);
    expect(result.errors).toMatchObject({
      name: "Enter a product name",
      categoryId: "Choose a category",
      basePrice: "Enter the base price",
      weightGrams: "Enter the packed weight in grams",
      variants: "Turn on at least one size",
    });
  });

  it("accepts the smallest possible product and fills in everything left empty", () => {
    const result = validateProduct(minimal());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      slug: "plain-kurta",
      lengthCm: 10,
      widthCm: 10,
      heightCm: 10,
      weightGrams: 400,
      returnWindowDays: 7,
      customizationFee: 0,
      leadTimeDays: 0,
      description: undefined,
      hsnCode: undefined,
    });
    expect(result.data.variants).toEqual([{ size: "M", sku: "PLAIN-KURTA-M", stock: 0, priceDelta: 0, isActive: true }]);
  });

  it("needs the weight even when everything else is filled in", () => {
    const result = validateProduct(valid({ weightGrams: "" }));
    expect(!result.ok && result.errors.weightGrams).toBe("Enter the packed weight in grams");
  });

  it("uses what was typed for the box size when it is given", () => {
    const result = validateProduct(minimal({ lengthCm: "40", widthCm: "30" }));
    expect(result.ok && result.data).toMatchObject({ lengthCm: 40, widthCm: 30, heightCm: 10 });
  });

  it("makes a different SKU for each size when none are typed", () => {
    const rows = emptyVariantRows().map((r) => (["M", "L"].includes(r.size) ? { ...r, enabled: true } : r));
    const result = validateProduct(minimal({ variants: rows }));

    expect(result.ok && result.data.variants.map((v) => v.sku)).toEqual(["PLAIN-KURTA-M", "PLAIN-KURTA-L"]);
  });

  it("requires at least one size to be on", () => {
    const result = validateProduct(valid({ variants: emptyVariantRows() }));
    expect(!result.ok && result.errors.variants).toBe("Turn on at least one size");
  });

  it("rejects duplicate SKUs that were typed", () => {
    const rows = emptyVariantRows().map((r) => (["M", "L"].includes(r.size) ? { ...r, enabled: true, sku: "SAME", stock: "1" } : r));
    const result = validateProduct(valid({ variants: rows }));
    expect(!result.ok && result.errors.variants).toBe("SKUs must be unique");
  });

  it("still needs a lead time for made-to-order products", () => {
    const missing = validateProduct(valid({ fulfillmentType: "MADE_TO_ORDER", leadTimeDays: "" }));
    expect(!missing.ok && missing.errors.leadTimeDays).toBeDefined();

    const ok = validateProduct(valid({ fulfillmentType: "MADE_TO_ORDER", leadTimeDays: "14" }));
    expect(ok.ok && ok.data.leadTimeDays).toBe(14);
  });

  it("ignores the return window for a non-returnable product", () => {
    const result = validateProduct(valid({ isReturnable: false, returnWindowDays: "7" }));
    expect(result.ok && result.data.returnWindowDays).toBe(0);
  });

  it("rejects an extra charge that would make the price negative, on that size", () => {
    const result = validateProduct(valid({ basePrice: "100", variants: withRow("M", { enabled: true, sku: "TST-M", stock: "5", priceDelta: "-200" }) }));
    expect(!result.ok && result.errors["variant.M.priceDelta"]).toBe("Price would be negative");
  });

  it("explains a value that is not a number", () => {
    const result = validateProduct(valid({ weightGrams: "heavy" }));
    expect(!result.ok && result.errors.weightGrams).toBe("Enter a number");
  });

  it("builds slugs and SKUs", () => {
    expect(slugify("  Blush Mirrorwork Lehenga! ")).toBe("blush-mirrorwork-lehenga");
    expect(suggestSku("test-saree", "XL")).toBe("TEST-SAREE-XL");
  });
});

describe("findParentId", () => {
  it("finds the category a subcategory belongs to, and a top-level category itself", () => {
    expect(findParentId(categories, "c1a")).toBe("c1");
    expect(findParentId(categories, "c1")).toBe("c1");
    expect(findParentId(categories, "c2")).toBe("c2");
    expect(findParentId(categories, "")).toBe("");
    expect(findParentId(categories, "nope")).toBe("");
  });
});

describe("VariantMatrix", () => {
  it("keeps a size's inputs off until the size is turned on, then suggests a SKU", async () => {
    const onChange = vi.fn();
    render(<VariantMatrix rows={emptyVariantRows()} basePrice="8999" slug="test-saree" errors={{}} onChange={onChange} />);

    expect(screen.getByLabelText("Stock XL")).toBeDisabled();
    await userEvent.click(screen.getByLabelText("Sell size XL"));

        const rows = onChange.mock.calls[0]![0] as ProductFormValues["variants"];
    expect(rows.find((r) => r.size === "XL")).toMatchObject({ enabled: true, sku: "TEST-SAREE-XL" });
    expect(rows.find((r) => r.size === "M")?.enabled).toBe(false);
  });

  it("shows what the customer pays for each size", () => {
    const rows = emptyVariantRows().map((r) => (r.size === "XL" ? { ...r, enabled: true, sku: "X", stock: "1", priceDelta: "2700" } : r));
    render(<VariantMatrix rows={rows} basePrice="8999" slug="x" errors={{}} onChange={() => undefined} />);

    expect(screen.getByText("₹11,699")).toBeInTheDocument();
  });

  it("shows the error for a single cell", () => {
    const rows = emptyVariantRows().map((r) => (r.size === "M" ? { ...r, enabled: true } : r));
    render(<VariantMatrix rows={rows} basePrice="100" slug="x" errors={{ "variant.M.sku": "Enter a SKU" }} onChange={() => undefined} />);

    expect(screen.getByText("Enter a SKU")).toBeInTheDocument();
  });
});

describe("ProductForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("blocks submit and shows what is wrong when the form is invalid", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ name: "", slug: "" })} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(screen.getByText("Enter a product name")).toBeInTheDocument();
    expect(screen.getByText("Please fix the highlighted fields.")).toBeInTheDocument();
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it("fills the slug from the name and submits the converted values", async () => {
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
    render(<ProductForm mode="create" categories={categories} initial={valid({ name: "", slug: "" })} />);

    await userEvent.type(screen.getByLabelText("Name"), "Blush Dress");
    expect(screen.getByLabelText("Slug")).toHaveValue("blush-dress");
    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(mocks.createProduct).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Blush Dress", slug: "blush-dress", categoryId: "c1a", basePrice: 899900 }),
    );
    expect(mocks.push).toHaveBeenCalledWith("/admin/products");
  });

  it("stops changing the slug once the admin edits it by hand", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ name: "", slug: "" })} />);

    await userEvent.type(screen.getByLabelText("Slug"), "my-own-slug");
    await userEvent.type(screen.getByLabelText("Name"), "Something Else");

    expect(screen.getByLabelText("Slug")).toHaveValue("my-own-slug");
  });

  it("saves a product with only the essentials filled in", async () => {
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
    render(<ProductForm mode="create" categories={categories} initial={minimal()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(mocks.createProduct).toHaveBeenCalledWith(expect.objectContaining({ name: "Plain Kurta", weightGrams: 400, lengthCm: 10, widthCm: 10, heightCm: 10 }));
  });

  it("shows the server's message and stays on the page when saving fails", async () => {
    mocks.createProduct.mockResolvedValue({ ok: false, error: "Slug or SKU already exists" });
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(await screen.findByText("Slug or SKU already exists")).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.back).not.toHaveBeenCalled();
  });

  it("saves changes to an existing product with updateProduct", async () => {
    mocks.updateProduct.mockResolvedValue({ ok: true, id: "p1" });
    render(<ProductForm mode="edit" productId="p1" categories={categories} initial={valid()} />);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(mocks.updateProduct).toHaveBeenCalledWith("p1", expect.objectContaining({ slug: "test-saree" }));
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it("shows the lead time and customization fee fields only when they apply", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    expect(screen.queryByLabelText("Lead time (days)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Customization fee (₹)")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Fulfilment"), "MADE_TO_ORDER");
    await userEvent.click(screen.getByLabelText("Customizable (the admin approves a price first)"));

    expect(screen.getByLabelText("Lead time (days)")).toBeInTheDocument();
    expect(screen.getByLabelText("Customization fee (₹)")).toBeInTheDocument();
  });
});

describe("ProductForm categories", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
  });

  it("asks for a subcategory after a category that has them, and saves under the subcategory", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ categoryId: "" })} />);
    expect(screen.queryByLabelText("Subcategory")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Category"), "Ethnic Wear");
    expect(screen.getByLabelText("Subcategory")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByText("Choose a subcategory")).toBeInTheDocument();
    expect(mocks.createProduct).not.toHaveBeenCalled();

    await userEvent.selectOptions(screen.getByLabelText("Subcategory"), "Sarees");
    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(mocks.createProduct).toHaveBeenCalledWith(expect.objectContaining({ categoryId: "c1a" }));
  });

  it("needs no subcategory for a category that has none", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ categoryId: "" })} />);

    await userEvent.selectOptions(screen.getByLabelText("Category"), "Bridal Collection");
    expect(screen.queryByLabelText("Subcategory")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(mocks.createProduct).toHaveBeenCalledWith(expect.objectContaining({ categoryId: "c2" }));
  });

  it("shows an existing product's category and subcategory", () => {
    render(<ProductForm mode="edit" productId="p1" categories={categories} initial={valid({ categoryId: "c1a" })} />);

    expect(screen.getByLabelText("Category")).toHaveValue("c1");
    expect(screen.getByLabelText("Subcategory")).toHaveValue("c1a");
  });

  it("forgets the subcategory when the category is changed", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    await userEvent.selectOptions(screen.getByLabelText("Category"), "Bridal Collection");
    await userEvent.selectOptions(screen.getByLabelText("Category"), "Ethnic Wear");

    expect(screen.getByLabelText("Subcategory")).toHaveValue("");
  });

  it("says so when there are no categories at all", () => {
    render(<ProductForm mode="create" categories={[]} initial={valid({ categoryId: "" })} />);

    expect(screen.getByText(/No categories exist yet/)).toBeInTheDocument();
  });
});

describe("ProductForm remembered sizes", () => {
  const remember = (sizes: object[]): void => window.localStorage.setItem(SIZE_DEFAULTS_KEY, JSON.stringify(sizes));

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
  });

  it("starts a new product with the sizes, stock and extra charges from the last one", async () => {
    remember([
      { size: "XL", stock: "3", priceDelta: "2700" },
      { size: "XXL", stock: "1", priceDelta: "4500" },
    ]);
    render(<ProductForm mode="create" categories={categories} initial={emptyValues()} />);

    await waitFor(() => expect(screen.getByLabelText("Sell size XL")).toBeChecked());
    expect(screen.getByLabelText("Stock XL")).toHaveValue(3);
    expect(screen.getByLabelText("Extra charge XL")).toHaveValue(2700);
    expect(screen.getByLabelText("Extra charge XXL")).toHaveValue(4500);
    expect(screen.getByLabelText("Sell size M")).not.toBeChecked();
    expect(screen.getByText(/last product you added on this device/)).toBeInTheDocument();
  });

  it("does not touch an existing product", () => {
    remember([{ size: "XL", stock: "3", priceDelta: "2700" }]);
    render(<ProductForm mode="edit" productId="p1" categories={categories} initial={valid()} />);

    expect(screen.getByLabelText("Sell size XL")).not.toBeChecked();
    expect(screen.queryByText(/last product you added/)).not.toBeInTheDocument();
  });

  it("remembers what was used once a new product is created, but never the SKU", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ variants: withRow("XL", { enabled: true, sku: "TST-XL", stock: "2", priceDelta: "2700" }) })} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    await waitFor(() => expect(loadSizeDefaults()).toEqual([{ size: "XL", stock: "2", priceDelta: "2700" }]));
    expect(window.localStorage.getItem(SIZE_DEFAULTS_KEY)).not.toContain("TST-XL");
  });

  it("remembers nothing when saving fails", async () => {
    mocks.createProduct.mockResolvedValue({ ok: false, error: "Slug or SKU already exists" });
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByText("Slug or SKU already exists");

    expect(loadSizeDefaults()).toEqual([]);
  });

  it("can start from empty, which also forgets them", async () => {
    remember([{ size: "XL", stock: "3", priceDelta: "2700" }]);
    render(<ProductForm mode="create" categories={categories} initial={emptyValues()} />);
    await waitFor(() => expect(screen.getByLabelText("Sell size XL")).toBeChecked());

    await userEvent.click(screen.getByRole("button", { name: "Start from empty" }));

    expect(screen.getByLabelText("Sell size XL")).not.toBeChecked();
    expect(loadSizeDefaults()).toEqual([]);
  });
});