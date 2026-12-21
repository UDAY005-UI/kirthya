import {
  renderCustomizationApproved,
  renderCustomizationRejected,
  renderOrderConfirmed,
  renderRefundProcessed,
} from "./templates";

const site = { storeName: "Kirthya", siteUrl: "https://shop.example.com" };

const order = {
  ...site,
  orderNumber: "KRT-261212-ABC234",
  orderUrl: "https://shop.example.com/orders/order_1",
  items: [
    { name: "Ivory Anarkali Suit", size: "XL", qty: 2, lineTotal: 2339800 },
    { name: "Silk Saree", size: "FREE_SIZE", qty: 1, lineTotal: 1499900 },
  ],
  subtotal: 3839700,
  shippingFee: 9900,
  discount: 0,
  total: 3849600,
  shipTo: "Riya Sen, 12B, Kolkata, 700016",
  hasMadeToOrder: false,
};

describe("order confirmed", () => {
  it("shows the order number, every item, the totals and a link, in both html and text", () => {
    const mail = renderOrderConfirmed(order);

    expect(mail.subject).toBe("Order KRT-261212-ABC234 confirmed");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("KRT-261212-ABC234");
      expect(body).toContain("Ivory Anarkali Suit");
      expect(body).toContain("₹23,398");
      expect(body).toContain("Free size");
      expect(body).toContain("₹38,496");
      expect(body).toContain("https://shop.example.com/orders/order_1");
      expect(body).toContain("Riya Sen, 12B, Kolkata, 700016");
    }
  });

  it("says shipping is free at zero, and mentions a discount only when there is one", () => {
    expect(renderOrderConfirmed({ ...order, shippingFee: 0 }).text).toContain("Shipping: Free");
    expect(renderOrderConfirmed(order).text).not.toContain("Discount");
    expect(renderOrderConfirmed({ ...order, discount: 50000 }).text).toContain("Discount: -₹500");
  });

  it("mentions made-to-order only when an item is", () => {
    expect(renderOrderConfirmed(order).text).not.toContain("made to order");
    expect(renderOrderConfirmed({ ...order, hasMadeToOrder: true }).text).toContain("made to order");
  });

  it("does not repeat the courier's own shipping notifications", () => {
    const { text } = renderOrderConfirmed(order);
    expect(text).not.toMatch(/tracking number|AWB|out for delivery/i);
  });

  it("escapes anything a customer or admin could have typed", () => {
    const mail = renderOrderConfirmed({
      ...order,
      items: [{ name: `<script>alert("x")</script> & Co`, size: "M", qty: 1, lineTotal: 100 }],
      shipTo: `<img src=x onerror=alert(1)>`,
    });

    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).toContain("&amp; Co");
    expect(mail.text).toContain(`<script>alert("x")</script> & Co`); // plain text is not html
  });
});

describe("customization decision", () => {
  const approved = {
    ...site,
    productName: "Blush Lehenga",
    finalPrice: 1500000,
    leadTimeDays: 21,
    expiresAt: new Date("2026-12-14T07:50:00Z"),
    note: "Gold zari border <3",
    customizationsUrl: "https://shop.example.com/account/customizations",
  };

  it("approved: price, timeline, the deadline in Indian time and where to go next", () => {
    const mail = renderCustomizationApproved(approved);

    expect(mail.subject).toBe("Your customization for Blush Lehenga is approved");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("₹15,000");
      expect(body).toContain("about 21 days");
      expect(body).toMatch(/14.{1,3}Dec.{1,3}2026/);
      expect(body).toContain("1:20");
      expect(body).toContain("https://shop.example.com/account/customizations");
    }
    expect(mail.html).toContain("Gold zari border &lt;3");
  });

  it("approved: leaves out the note when there is none", () => {
    expect(renderCustomizationApproved({ ...approved, note: null }).text).not.toContain("Note from us");
  });

  it("rejected: gives the reason when there is one", () => {
    const mail = renderCustomizationRejected({
      ...site,
      productName: "Blush Lehenga",
      reason: "Not possible in silk",
      customizationsUrl: "https://shop.example.com/account/customizations",
    });

    expect(mail.subject).toBe("Update on your customization for Blush Lehenga");
    expect(mail.text).toContain("Reason: Not possible in silk");
    expect(mail.html).toContain("Not possible in silk");
    expect(renderCustomizationRejected({ ...site, productName: "X", reason: null, customizationsUrl: "u" }).text).not.toContain("Reason:");
  });
});

describe("refund processed", () => {
  it("shows the amount, the order and the usual wait", () => {
    const mail = renderRefundProcessed({ ...site, orderNumber: "KRT-261212-ABC234", amount: 40000, orderUrl: "https://shop.example.com/orders/order_1" });

    expect(mail.subject).toBe("Refund of ₹400 for order KRT-261212-ABC234");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("₹400");
      expect(body).toContain("KRT-261212-ABC234");
      expect(body).toContain("5 to 7 working days");
    }
  });
});