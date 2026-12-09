import { expect, test } from "@playwright/test";
import { DEFAULT_LOCALE, PACKS } from "../../src/i18n/languages.generated";
import { strings } from "./client";

/** The site's wording in its default language. */
const ui = strings(DEFAULT_LOCALE);

test("home page is in the default language and its direction, with a working skip link", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", DEFAULT_LOCALE);
  await expect(page.locator("html")).toHaveAttribute("dir", PACKS[DEFAULT_LOCALE].dir);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: ui["nav.skipToContent"] })).toBeFocused();
});

test("health check answers", async ({ request }) => {
  const response = await request.get("/healthz");
  expect([200, 503]).toContain(response.status());
});
