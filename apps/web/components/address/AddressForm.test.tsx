import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyAddressValues, type AddressFormValues } from "../../lib/address-form";

const mocks = vi.hoisted(() => ({ check: vi.fn(), geocode: vi.fn() }));

vi.mock("../../lib/serviceability", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/serviceability")>()),
  checkServiceability: mocks.check,
}));
vi.mock("../../lib/google-maps", () => ({ isMapsConfigured: () => false, geocodePincode: mocks.geocode }));
vi.mock("./MapPicker", () => ({ default: () => null }));

import AddressForm from "./AddressForm";

const serviceable = (pincode: string) => ({ pincode, serviceable: true, estimatedDays: 3, estimatedDeliveryDate: "2026-12-18" });
const notServiceable = (pincode: string) => ({ pincode, serviceable: false, estimatedDays: null, estimatedDeliveryDate: null });

function valid(over: Partial<AddressFormValues> = {}): AddressFormValues {
  return {
    ...emptyAddressValues(),
    receiverName: "Riya Sen",
    receiverPhone: "9876543210",
    house: "12B",
    street: "Park Street",
    pincode: "700016",
    city: "Kolkata",
    state: "West Bengal",
    ...over,
  };
}

const checkedPincodes = (): string[] => mocks.check.mock.calls.map((c) => c[0] as string);
const save = () => userEvent.click(screen.getByRole("button", { name: "Save address" }));

async function replacePincode(value: string): Promise<void> {
  const input = screen.getByLabelText("Pincode");
  await userEvent.clear(input);
  await userEvent.type(input, value);
}

function setup(over: Partial<AddressFormValues> = {}, onSubmit = vi.fn().mockResolvedValue(null)) {
  render(<AddressForm initial={valid(over)} onSubmit={onSubmit} />);
  return { onSubmit };
}

describe("AddressForm delivery check", () => {
  beforeEach(() => {
    mocks.check.mockReset();
    mocks.geocode.mockReset();
    mocks.check.mockImplementation(async (pincode: string) => serviceable(pincode));
  });

  it("checks delivery for the starting pincode, and again each time the pincode is edited", async () => {
    setup();
    await waitFor(() => expect(checkedPincodes()).toEqual(["700016"]), { timeout: 3000 });

    await replacePincode("560001");

    await waitFor(() => expect(checkedPincodes()).toEqual(["700016", "560001"]), { timeout: 3000 });
    expect(await screen.findByText(/Delivery available/)).toBeInTheDocument();
  });

  it("does not check while the pincode is incomplete", async () => {
    setup({ pincode: "" });

    await userEvent.type(screen.getByLabelText("Pincode"), "5600");
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("shows the delivery estimate for a serviceable pincode", async () => {
    setup();
    expect(await screen.findByText(/Delivery available · by/, undefined, { timeout: 3000 })).toBeInTheDocument();
  });

  it("blocks saving a pincode that cannot be delivered to", async () => {
    mocks.check.mockImplementation(async (pincode: string) => notServiceable(pincode));
    const { onSubmit } = setup({ pincode: "700000" });

    expect(await screen.findByText(/do not deliver to this pincode/, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save address" })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("still lets the address be saved when the delivery check itself fails", async () => {
    mocks.check.mockRejectedValue(new Error("Shiprocket down"));
    const { onSubmit } = setup();

    expect(await screen.findByText(/could not check delivery/, undefined, { timeout: 3000 })).toBeInTheDocument();
    await save();

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("ignores a slow answer for a pincode that has since been changed", async () => {
    let resolveFirst: (value: ReturnType<typeof notServiceable>) => void = () => undefined;
    mocks.check.mockImplementation((pincode: string) =>
      pincode === "700016" ? new Promise((resolve) => (resolveFirst = resolve)) : Promise.resolve(serviceable(pincode)),
    );
    setup();
    await waitFor(() => expect(checkedPincodes()).toEqual(["700016"]), { timeout: 3000 });

    await replacePincode("560001");
    expect(await screen.findByText(/Delivery available/, undefined, { timeout: 3000 })).toBeInTheDocument();
    resolveFirst(notServiceable("700016"));

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/do not deliver/)).not.toBeInTheDocument();
  });
});

describe("AddressForm saving", () => {
  beforeEach(() => {
    mocks.check.mockReset();
    mocks.check.mockImplementation(async (pincode: string) => serviceable(pincode));
  });

  it("sends clean data to onSubmit", async () => {
    const { onSubmit } = setup({ receiverPhone: "98765 43210", landmark: "  Near the post office " });
    await screen.findByText(/Delivery available/, undefined, { timeout: 3000 });

    await save();

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        receiverName: "Riya Sen",
        receiverPhone: "9876543210",
        house: "12B",
        landmark: "Near the post office",
        pincode: "700016",
        city: "Kolkata",
        state: "West Bengal",
        isDefault: false,
      }),
    );
  });

  it("explains what is missing and does not submit", async () => {
    const { onSubmit } = setup({ receiverName: "", house: "", receiverPhone: "12345" });

    await save();

    expect(screen.getByText("Enter the receiver's name")).toBeInTheDocument();
    expect(screen.getByText("Enter your house or flat number")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid Indian mobile number")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the message the server gave when saving fails", async () => {
    setup({}, vi.fn().mockResolvedValue("Delivery is not available to pincode 700016"));

    await save();

    expect(await screen.findByText("Delivery is not available to pincode 700016")).toBeInTheDocument();
  });

  it("lets city and state be typed when they cannot be looked up from the pincode", () => {
    setup();

    expect(screen.getByLabelText("City")).not.toHaveAttribute("readonly");
    expect(screen.getByLabelText("State")).not.toHaveAttribute("readonly");
  });

  it("keeps an existing default address as the default", () => {
    setup({ isDefault: true });
    expect(screen.getByLabelText(/Make this my default address/)).toBeDisabled();
  });
});