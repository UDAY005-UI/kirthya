import { expect, test } from "@playwright/test";

test("browse a category, open a product, pick a size and add it to the cart", async ({ page }) => {
  await page.goto("/c/ethnic-wear/suits");
  await expect(page.getByRole("heading", { name: "Suits", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: /Ivory Chikankari Anarkali Suit/ }).first().click();
  await expect(page).toHaveURL(/\/p\/ivory-chikankari-anarkali-suit/);

  await expect(page.getByTestId("price")).toHaveText("₹8,999");
  await page.getByRole("radio", { name: /^XL/ }).click();
  await expect(page.getByTestId("price")).toHaveText("₹11,699");

  await page.getByRole("button", { name: "Add to cart" }).click();

  const cart = page.getByRole("dialog", { name: "Shopping cart" });
  await expect(cart.getByText("Ivory Chikankari Anarkali Suit")).toBeVisible();
  await expect(cart.getByText("₹11,699").first()).toBeVisible();

  await page.goto("/cart");
  await expect(page.getByRole("main").getByText("Ivory Chikankari Anarkali Suit")).toBeVisible();
  await expect(page.getByRole("main").getByText("₹11,699").first()).toBeVisible();
});