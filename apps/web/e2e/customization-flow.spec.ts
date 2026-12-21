import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

try {
  process.loadEnvFile(".env.local");
} catch {
}

const { E2E_CUSTOMER_EMAIL, E2E_CUSTOMER_PASSWORD, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } = process.env;
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
test.describe.configure({ mode: "serial" });
test.skip(!(E2E_CUSTOMER_EMAIL && E2E_CUSTOMER_PASSWORD && E2E_ADMIN_EMAIL && E2E_ADMIN_PASSWORD), "Set E2E_CUSTOMER_* and E2E_ADMIN_* to run this flow");

test.beforeAll(async () => {
  await clerkSetup();
});

async function signIn(browser: Browser, identifier: string, password: string): Promise<Page> {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await setupClerkTestingToken({ page });
  await page.goto("/");
  await clerk.signIn({ page, signInParams: { strategy: "password", identifier, password } });
  return page;
}

test("a customer requests a customization, the admin approves it, and it reaches the cart at the approved price", async ({ browser }) => {
  const note = `E2E customization ${Date.now()}: add a gold zari border`;
  const marker = note.slice(0, 40);

  const customer = await signIn(browser, E2E_CUSTOMER_EMAIL as string, E2E_CUSTOMER_PASSWORD as string);
  const admin = await signIn(browser, E2E_ADMIN_EMAIL as string, E2E_ADMIN_PASSWORD as string);

  await customer.goto("/p/blush-mirrorwork-lehenga");
  await customer.getByText("Want this customized?").click();
  await customer.getByLabel("What would you like changed?").fill(note);
  await customer.getByRole("button", { name: "Send request" }).click();
  await expect(customer.getByText("Request sent")).toBeVisible();

  await customer.goto("/account/customizations");
  await expect(customer.locator("li", { hasText: marker }).getByText("Awaiting approval")).toBeVisible();

  await admin.goto("/admin/customizations?status=PENDING");
  await admin.getByRole("link", { name: marker }).click();
  await admin.getByLabel("Price for the customer (₹)").fill("35000");
  await admin.getByLabel("Time to make (days)").fill("21");
  admin.once("dialog", (dialog) => void dialog.accept());
  await admin.getByRole("button", { name: "Approve and email customer" }).click();
  await expect(admin.getByRole("heading", { name: "Decision" })).toBeVisible();

  await customer.goto("/account/customizations");
  const card = customer.locator("li", { hasText: marker });
  await expect(card.getByText("Approved", { exact: true })).toBeVisible();
  await expect(card.getByText("₹35,000 for one piece")).toBeVisible();

  await card.getByRole("button", { name: "Add to cart" }).click();
  const cart = customer.getByRole("dialog", { name: "Shopping cart" });
  await expect(cart.getByText("Blush Mirrorwork Lehenga")).toBeVisible();
  await expect(cart.getByText("₹35,000").first()).toBeVisible();

  await customer.goto("/cart");
  await expect(customer.getByText("Price valid until")).toBeVisible();
});