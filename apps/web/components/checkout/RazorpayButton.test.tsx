import type { CheckoutResponse } from "@repo/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api-client";
import type { RazorpayFailure, RazorpayOptions } from "../../lib/razorpay";

const mocks = vi.hoisted(() => ({ api: vi.fn(), load: vi.fn(), open: vi.fn(), on: vi.fn() }));

vi.mock("../../lib/queries", () => ({ useApi: () => mocks.api }));
vi.mock("../../lib/razorpay", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/razorpay")>()),
  loadRazorpay: mocks.load,
}));

import RazorpayButton, { StartHandledError } from "./RazorpayButton";

const order: CheckoutResponse = {
  orderId: "order_1",
  orderNumber: "KRT-261212-ABC234",
  razorpayOrderId: "order_rp_1",
  razorpayKeyId: "rzp_test_key",
  amount: 1169900,
  currency: "INR",
};

let options: RazorpayOptions;
let fireFailure: (failure: RazorpayFailure) => void;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.api.mockResolvedValue({});
  mocks.on.mockImplementation((_event: string, callback: (f: RazorpayFailure) => void) => {
    fireFailure = callback;
  });
  class FakeRazorpay {
    open = mocks.open;
    on = mocks.on;
    constructor(o: RazorpayOptions) {
      options = o;
    }
  }
  mocks.load.mockResolvedValue(FakeRazorpay);
});

function setup(start = vi.fn().mockResolvedValue(order)) {
  const onPaid = vi.fn();
  render(<RazorpayButton label="Pay ₹11,699" start={start} onPaid={onPaid} prefill={{ name: "Riya" }} />);
  return { start, onPaid };
}

const pay = () => userEvent.click(screen.getByRole("button", { name: /Pay ₹11,699|Complete the payment/ }));

describe("RazorpayButton", () => {
  it("opens the payment window with the amount and order the server decided", async () => {
    const { start } = setup();

    await pay();

    await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
    expect(start).toHaveBeenCalledTimes(1);
    expect(options).toMatchObject({
      key: "rzp_test_key",
      order_id: "order_rp_1",
      amount: 1169900,
      currency: "INR",
      description: "Order KRT-261212-ABC234",
      prefill: { name: "Riya" },
    });
  });

  it("on success verifies the payment, then goes to the order", async () => {
    const { onPaid } = setup();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());

    options.handler({ razorpay_order_id: "order_rp_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" });

    await waitFor(() => expect(onPaid).toHaveBeenCalledWith("order_1"));
    expect(mocks.api).toHaveBeenCalledWith("/payments/verify", {
      method: "POST",
      body: { razorpay_order_id: "order_rp_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" },
    });
  });

  it("still goes to the order when the verify call fails, because the webhook confirms it", async () => {
    mocks.api.mockRejectedValue(new Error("network"));
    const { onPaid } = setup();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());

    options.handler({ razorpay_order_id: "order_rp_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" });

    await waitFor(() => expect(onPaid).toHaveBeenCalledWith("order_1"));
  });

  it("when the window is closed, says so and lets the customer retry on the same order", async () => {
    const { start, onPaid } = setup();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));

    options.modal?.ondismiss?.();

    expect(await screen.findByText(/Payment was not completed/)).toBeInTheDocument();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(2));
    expect(start).toHaveBeenCalledTimes(1); // no second order
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("does not treat the window closing after a successful payment as a cancel", async () => {
    setup();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());

    options.handler({ razorpay_order_id: "order_rp_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" });
    options.modal?.ondismiss?.();

    expect(screen.queryByText(/Payment was not completed/)).not.toBeInTheDocument();
  });

  it("shows the reason when a payment fails", async () => {
    setup();
    await pay();
    await waitFor(() => expect(mocks.on).toHaveBeenCalled());

    fireFailure({ error: { description: "Your payment was declined by the bank" } });

    expect(await screen.findByRole("alert")).toHaveTextContent("declined by the bank");
  });

  it("shows why the order could not be created and opens no window", async () => {
    const { onPaid } = setup(vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "Some items in your cart changed. Please review your cart.")));

    await pay();

    expect(await screen.findByRole("alert")).toHaveTextContent("Some items in your cart changed");
    expect(mocks.open).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pay ₹11,699" })).toBeEnabled();
  });

  it("shows nothing when the caller already handled the problem", async () => {
    setup(vi.fn().mockRejectedValue(new StartHandledError()));

    await pay();

    await waitFor(() => expect(screen.getByRole("button", { name: "Pay ₹11,699" })).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains when the payment window cannot load", async () => {
    const { RazorpayLoadError } = await import("../../lib/razorpay");
    mocks.load.mockRejectedValue(new RazorpayLoadError());
    setup();

    await pay();

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not open the payment window");
  });

  it("ignores a second click while the window is open", async () => {
    const { start } = setup();
    await pay();
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());

    expect(screen.getByRole("button", { name: /Complete the payment/ })).toBeDisabled();
    expect(start).toHaveBeenCalledTimes(1);
  });
});