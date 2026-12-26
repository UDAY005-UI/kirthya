import { describe, expect, it } from "vitest";
import { customizeLink, WHATSAPP_NUMBER } from "./whatsapp";

const message = (link: string): string => new URL(link).searchParams.get("text") ?? "";

describe("customizeLink", () => {
  it("opens a chat with the owner's number", () => {
    const link = customizeLink({ productName: "Blush Lehenga", productUrl: "https://shop.example.com/p/blush-lehenga" });

    expect(WHATSAPP_NUMBER).toBe("919163786581");
    expect(link.startsWith("https://wa.me/919163786581?text=")).toBe(true);
  });

  it("types the product, the size and the link into the message", () => {
    const text = message(customizeLink({ productName: "Blush Lehenga", productUrl: "https://shop.example.com/p/blush-lehenga", size: "XL" }));

    expect(text).toContain('"Blush Lehenga"');
    expect(text).toContain("(size XL)");
    expect(text).toContain("https://shop.example.com/p/blush-lehenga");
  });

  it("leaves the size out when there is none", () => {
    expect(message(customizeLink({ productName: "Blush Lehenga", productUrl: "https://shop.example.com/p/x" }))).not.toContain("size");
  });

  it("keeps ampersands, quotes and new lines intact", () => {
    const text = message(customizeLink({ productName: 'Tom & "Jerry"', productUrl: "https://shop.example.com/p/x?a=1&b=2" }));

    expect(text).toContain('Tom & "Jerry"');
    expect(text).toContain("https://shop.example.com/p/x?a=1&b=2");
    expect(text).toContain("\n");
  });
});