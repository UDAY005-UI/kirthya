import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyValues, emptyVariantRows, findParentId, poolStock, slugify, suggestSku, validateProduct, valuesFromProduct, withSlugSuffix, type ProductFormValues } from "../../lib/product-form";
import { loadSizeDefaults, SIZE_DEFAULTS_KEY } from "../../lib/size-defaults";
import type { AdminProduct, CategoryNode } from "../../lib/types";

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

const withRow = (size: string, patch: object): ProductFormValues["variants"] =>
  emptyVariantRows().map((r) => (r.size === size ? { ...r, ...patch } : r));

function valid(over: Partial<ProductFormValues> = {}): ProductFormValues {
  return {
    ...emptyValues(),
    name: "Test Saree",
    slug: "test-saree",
    categoryId: "c1a",
    basePrice: "8999",
    stock: "5",
    weightGrams: "800",
    lengthCm: "30",
    widthCm: "25",
    heightCm: "5",
    variants: withRow("M", { enabled: true, sku: "TST-M" }),
    ...over,
  };
}

/** The smallest form that is allowed: a name, a category, a price, the weight and one size, nothing else. */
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
  it("converts rupees to paise and gives every size that is on the same stock number", () => {
    const variants = emptyVariantRows().map((r) => (["M", "XL"].includes(r.size) ? { ...r, enabled: true, sku: `T-${r.size}`, priceDelta: r.size === "XL" ? "2700" : "0" } : r));
    const result = validateProduct(valid({ stock: "8", hsnCode: "6204", variants }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ name: "Test Saree", slug: "test-saree", basePrice: 899900, hsnCode: "6204", lengthCm: 30 });
    expect(result.data.variants).toEqual([
      { size: "M", sku: "T-M", stock: 8, priceDelta: 0, isActive: true },
      { size: "XL", sku: "T-XL", stock: 8, priceDelta: 270000, isActive: true },
    ]);
  });

  it("asks only for the essentials: name, category, price, weight and one size", () => {
    const result = validateProduct({ ...emptyValues(), variants: emptyVariantRows() });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["basePrice", "categoryId", "name", "variants", "weightGrams"]);
    expect(result.errors).toMatchObject({ name: "Enter a product name", categoryId: "Choose a category", basePrice: "Enter the base price", weightGrams: "Enter the packed weight in grams" });
  });

  it("accepts the smallest possible product and fills in everything left empty", () => {
    const result = validateProduct(minimal());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ slug: "plain-kurta", lengthCm: 10, widthCm: 10, heightCm: 10, weightGrams: 400, fulfillmentType: "READY_STOCK", leadTimeDays: 0, customizationFee: 0 });
    expect(result.data.variants).toEqual([{ size: "M", sku: "PLAIN-KURTA-M", stock: 0, priceDelta: 0, isActive: true }]);
  });

  it("keeps the link of an existing product instead of making a new one from the name", () => {
    const result = validateProduct(valid({ name: "Renamed Saree", slug: "test-saree" }));
    expect(result.ok && result.data.slug).toBe("test-saree");
  });

  it("explains a stock number that cannot be used", () => {
    const negative = validateProduct(valid({ stock: "-1" }));
    const fraction = validateProduct(valid({ stock: "2.5" }));
    const text = validateProduct(valid({ stock: "lots" }));

    expect(!negative.ok && negative.errors.stock).toBe("Cannot be negative");
    expect(!fraction.ok && fraction.errors.stock).toBe("Enter a whole number");
    expect(!text.ok && text.errors.stock).toBe("Enter a number");
  });

  it("needs the weight even when everything else is filled in", () => {
    const result = validateProduct(valid({ weightGrams: "" }));
    expect(!result.ok && result.errors.weightGrams).toBe("Enter the packed weight in grams");
  });

  it("rejects duplicate SKUs that were typed", () => {
    const rows = emptyVariantRows().map((r) => (["M", "L"].includes(r.size) ? { ...r, enabled: true, sku: "SAME" } : r));
    const result = validateProduct(valid({ variants: rows }));
    expect(!result.ok && result.errors.variants).toBe("SKUs must be unique");
  });

  it("rejects an extra charge that would make the price negative, on that size", () => {
    const result = validateProduct(valid({ basePrice: "100", variants: withRow("M", { enabled: true, sku: "TST-M", priceDelta: "-200" }) }));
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

describe("stock total", () => {
  it("uses the number when every size has the same, and adds them up when an older product differs", () => {
    expect(poolStock([5, 5, 5])).toBe(5);
    expect(poolStock([5, 3, 2])).toBe(10);
    expect(poolStock([])).toBe(0);
  });

  it("reads the total of an existing product from its active sizes only", () => {
    const product = {
      id: "p1",
      slug: "test-saree",
      name: "Test Saree",
      description: null,
      category: { id: "c1a", name: "Sarees", slug: "sarees", parentId: "c1" },
      basePrice: 899900,
      isActive: true,
      isArchived: false,
      isCustomizable: false,
      customizationFee: 0,
      fulfillmentType: "READY_STOCK",
      leadTimeDays: 0,
      weightGrams: 800,
      lengthCm: 30,
      widthCm: 25,
      heightCm: 5,
      hsnCode: null,
      images: [],
      variants: [
        { id: "a", size: "M", sku: "A", stock: 4, inStock: true, priceDelta: 0, unitPrice: 899900, isActive: true },
        { id: "b", size: "L", sku: "B", stock: 4, inStock: true, priceDelta: 0, unitPrice: 899900, isActive: true },
        { id: "c", size: "XL", sku: "C", stock: 99, inStock: true, priceDelta: 270000, unitPrice: 1169900, isActive: false },
      ],
      createdAt: "2026-12-01T00:00:00.000Z",
    } as unknown as AdminProduct;

    const values = valuesFromProduct(product);

    expect(values.stock).toBe("4");
    expect(values.slug).toBe("test-saree");
  });

  it("makes a different link and SKUs when a name is already taken", () => {
    const base = validateProduct(minimal());
    if (!base.ok) throw new Error("expected a valid product");

    const retried = withSlugSuffix(base.data, "ab12");

    expect(retried.slug).toBe("plain-kurta-ab12");
    expect(retried.variants[0]?.sku).toBe("PLAIN-KURTA-M-ab12");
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

    expect(screen.getByLabelText("Extra charge XL")).toBeDisabled();
    await userEvent.click(screen.getByLabelText("Sell size XL"));

    const rows = onChange.mock.calls[0]?.[0] as ProductFormValues["variants"];
    expect(rows.find((r) => r.size === "XL")).toMatchObject({ enabled: true, sku: "TEST-SAREE-XL" });
    expect(rows.find((r) => r.size === "M")?.enabled).toBe(false);
  });

  it("has no stock column, because stock is one number for the whole product", () => {
    render(<VariantMatrix rows={emptyVariantRows()} basePrice="100" slug="x" errors={{}} onChange={() => undefined} />);
    expect(screen.queryByLabelText("Stock XL")).not.toBeInTheDocument();
  });

  it("shows what the customer pays for each size", () => {
    const rows = withRow("XL", { enabled: true, sku: "X", priceDelta: "2700" });
    render(<VariantMatrix rows={rows} basePrice="8999" slug="x" errors={{}} onChange={() => undefined} />);

    expect(screen.getByText("₹11,699")).toBeInTheDocument();
  });

  it("shows the error for a single cell", () => {
    const rows = withRow("M", { enabled: true });
    render(<VariantMatrix rows={rows} basePrice="100" slug="x" errors={{ "variant.M.sku": "Enter a SKU" }} onChange={() => undefined} />);

    expect(screen.getByText("Enter a SKU")).toBeInTheDocument();
  });
});

describe("ProductForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("does not show the slug, return, replace or fulfilment options", () => {
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    for (const label of ["Slug", "Returnable", "Replaceable", "Return window (days)", "Fulfilment", "Lead time (days)"]) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(screen.getByLabelText("Stock (total for all sizes)")).toBeInTheDocument();
  });

  it("blocks submit and shows what is wrong when the form is invalid", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ name: "", slug: "" })} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(screen.getByText("Enter a product name")).toBeInTheDocument();
    expect(screen.getByText("Please fix the highlighted fields.")).toBeInTheDocument();
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it("makes the link from the name and sends the one stock number to every size", async () => {
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
    const variants = emptyVariantRows().map((r) => (["M", "XL"].includes(r.size) ? { ...r, enabled: true } : r));
    render(<ProductForm mode="create" categories={categories} initial={minimal({ name: "", variants })} />);

    await userEvent.type(screen.getByLabelText("Name"), "Blush Dress");
    await userEvent.type(screen.getByLabelText("Stock (total for all sizes)"), "8");
    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    const sent = mocks.createProduct.mock.calls[0]?.[0] as { slug: string; variants: { size: string; stock: number }[] };
    expect(sent.slug).toBe("blush-dress");
    expect(sent.variants.map((v) => [v.size, v.stock])).toEqual([["M", 8], ["XL", 8]]);
    expect(mocks.push).toHaveBeenCalledWith("/admin/products");
  });

  it("saves a product with only the essentials filled in", async () => {
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
    render(<ProductForm mode="create" categories={categories} initial={minimal()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(mocks.createProduct).toHaveBeenCalledWith(expect.objectContaining({ name: "Plain Kurta", slug: "plain-kurta", weightGrams: 400, fulfillmentType: "READY_STOCK" }));
  });

  it("shows the server's message and stays on the page when saving fails", async () => {
    mocks.createProduct.mockResolvedValue({ ok: false, error: "Slug or SKU already exists" });
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(await screen.findByText("Slug or SKU already exists")).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.back).not.toHaveBeenCalled();
  });

  it("saves changes to an existing product with updateProduct and keeps its link", async () => {
    mocks.updateProduct.mockResolvedValue({ ok: true, id: "p1" });
    render(<ProductForm mode="edit" productId="p1" categories={categories} initial={valid()} />);

    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "A New Name");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(mocks.updateProduct).toHaveBeenCalledWith("p1", expect.objectContaining({ name: "A New Name", slug: "test-saree" }));
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it("shows the customization fee only for customizable products", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    expect(screen.queryByLabelText("Customization fee (₹)")).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(/^Customizable/));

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
  const remember = (sizes: object[], stock = ""): void => window.localStorage.setItem(SIZE_DEFAULTS_KEY, JSON.stringify({ sizes, stock }));

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.createProduct.mockResolvedValue({ ok: true, id: "p1" });
  });

  it("starts a new product with the sizes, extra charges and stock from the last one", async () => {
    remember(
      [
        { size: "XL", priceDelta: "2700" },
        { size: "XXL", priceDelta: "4500" },
      ],
      "12",
    );
    render(<ProductForm mode="create" categories={categories} initial={emptyValues()} />);

    await waitFor(() => expect(screen.getByLabelText("Sell size XL")).toBeChecked());
    expect(screen.getByLabelText("Extra charge XL")).toHaveValue(2700);
    expect(screen.getByLabelText("Extra charge XXL")).toHaveValue(4500);
    expect(screen.getByLabelText("Stock (total for all sizes)")).toHaveValue(12);
    expect(screen.getByLabelText("Sell size M")).not.toBeChecked();
    expect(screen.getByText(/last product you added on this device/)).toBeInTheDocument();
  });

  it("does not touch an existing product", () => {
    remember([{ size: "XL", priceDelta: "2700" }], "12");
    render(<ProductForm mode="edit" productId="p1" categories={categories} initial={valid()} />);

    expect(screen.getByLabelText("Sell size XL")).not.toBeChecked();
    expect(screen.getByLabelText("Stock (total for all sizes)")).toHaveValue(5);
    expect(screen.queryByText(/last product you added/)).not.toBeInTheDocument();
  });

  it("remembers what was used once a new product is created, but never the SKU", async () => {
    render(<ProductForm mode="create" categories={categories} initial={valid({ stock: "2", variants: withRow("XL", { enabled: true, sku: "TST-XL", priceDelta: "2700" }) })} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));

    await waitFor(() => expect(loadSizeDefaults()).toEqual({ sizes: [{ size: "XL", priceDelta: "2700" }], stock: "2" }));
    expect(window.localStorage.getItem(SIZE_DEFAULTS_KEY)).not.toContain("TST-XL");
  });

  it("remembers nothing when saving fails", async () => {
    mocks.createProduct.mockResolvedValue({ ok: false, error: "Slug or SKU already exists" });
    render(<ProductForm mode="create" categories={categories} initial={valid()} />);

    await userEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByText("Slug or SKU already exists");

    expect(loadSizeDefaults()).toEqual({ sizes: [], stock: "" });
  });

  it("can start from empty, which also forgets them", async () => {
    remember([{ size: "XL", priceDelta: "2700" }], "12");
    render(<ProductForm mode="create" categories={categories} initial={emptyValues()} />);
    await waitFor(() => expect(screen.getByLabelText("Sell size XL")).toBeChecked());

    await userEvent.click(screen.getByRole("button", { name: "Start from empty" }));

    expect(screen.getByLabelText("Sell size XL")).not.toBeChecked();
    expect(screen.getByLabelText("Stock (total for all sizes)")).toHaveValue(null);
    expect(loadSizeDefaults()).toEqual({ sizes: [], stock: "" });
  });
});