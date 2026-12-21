import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreProduct, StoreVariant } from "../../lib/store-types";

const mocks = vi.hoisted(() => ({ add: vi.fn(), open: vi.fn() }));

vi.mock("../../lib/queries", () => ({ useCartActions: () => ({ add: mocks.add }) }));
vi.mock("./cart-ui", () => ({ useCartDrawer: () => ({ open: mocks.open, close: vi.fn(), isOpen: false }) }));

import ProductPurchase from "./ProductPurchase";
import SizeSelector from "./SizeSelector";

const variants: StoreVariant[] = [
  { id: "v_s", size: "S", inStock: true, priceDelta: 0, unitPrice: 899900, isActive: true },
  { id: "v_xl", size: "XL", inStock: true, priceDelta: 270000, unitPrice: 1169900, isActive: true },
  { id: "v_xxl", size: "XXL", inStock: false, priceDelta: 450000, unitPrice: 1349900, isActive: true },
];

const product = (over: Partial<StoreProduct> = {}): StoreProduct => ({
  id: "p1",
  slug: "test-saree",
  name: "Test Saree",
  description: null,
  category: { id: "c1", name: "Sarees", slug: "sarees", parentId: "c0" },
  basePrice: 899900,
  priceFrom: 899900,
  isCustomizable: false,
  isReturnable: true,
  isReplaceable: true,
  returnWindowDays: 7,
  fulfillmentType: "READY_STOCK",
  leadTimeDays: 0,
  sizeChart: null,
  images: [],
  variants,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

describe("SizeSelector", () => {
  it("shows the extra charge only on sizes that cost more", () => {
    render(<SizeSelector variants={variants} value="v_s" onChange={() => undefined} />);

    expect(screen.getByRole("radio", { name: "S" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^XL\s*\+₹2,700$/ })).toBeInTheDocument();
  });

  it("disables a sold-out size and says so", () => {
    render(<SizeSelector variants={variants} value="v_s" onChange={() => undefined} />);

    const soldOut = screen.getByRole("radio", { name: /XXL/ });
    expect(soldOut).toBeDisabled();
    expect(soldOut).toHaveTextContent("Sold out");
  });

  it("marks the selected size and reports a new choice", async () => {
    const onChange = vi.fn();
    render(<SizeSelector variants={variants} value="v_s" onChange={onChange} />);

    expect(screen.getByRole("radio", { name: "S" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: /^XL/ }));

    expect(onChange).toHaveBeenCalledWith("v_xl");
  });
});

describe("ProductPurchase", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.add.mockResolvedValue(undefined);
  });

  it("updates the price as each size is chosen", async () => {
    render(<ProductPurchase product={product()} />);

    expect(screen.getByTestId("price")).toHaveTextContent("₹8,999");
    await userEvent.click(screen.getByRole("radio", { name: /^XL/ }));
    expect(screen.getByTestId("price")).toHaveTextContent("₹11,699");
    await userEvent.click(screen.getByRole("radio", { name: "S" }));
    expect(screen.getByTestId("price")).toHaveTextContent("₹8,999");
  });

  it("adds the chosen size and quantity, then opens the cart", async () => {
    render(<ProductPurchase product={product()} />);

    await userEvent.click(screen.getByRole("radio", { name: /^XL/ }));
    await userEvent.selectOptions(screen.getByLabelText("Quantity"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));

    expect(mocks.add).toHaveBeenCalledWith("v_xl", 2);
    expect(mocks.open).toHaveBeenCalled();
  });

  it("starts on the first size that is in stock", () => {
    const soldOutFirst = variants.map((v) => (v.id === "v_s" ? { ...v, inStock: false } : v));
    render(<ProductPurchase product={product({ variants: soldOutFirst })} />);

    expect(screen.getByRole("radio", { name: /^XL/ })).toHaveAttribute("aria-checked", "true");
  });

  it("cannot be bought when everything is sold out", () => {
    render(<ProductPurchase product={product({ variants: variants.map((v) => ({ ...v, inStock: false })) })} />);

    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
  });

  it("shows why adding failed and keeps the cart closed", async () => {
    mocks.add.mockRejectedValue(new Error("Your cart is full (20 items). Remove something to add more."));
    render(<ProductPurchase product={product()} />);

    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Your cart is full");
    expect(mocks.open).not.toHaveBeenCalled();
  });
});