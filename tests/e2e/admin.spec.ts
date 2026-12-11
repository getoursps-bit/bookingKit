import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import argon2 from "argon2";
import { generate, generateSecret } from "otplib";
import pg from "pg";
import sharp from "sharp";
import { SEED as seed } from "../../db/seed/structure";
import { searchPathOption } from "../../src/core/platform/db-schema";
import { DEV_DATABASE_URL } from "../setup/dev-db";
import { DEFAULT_LOCALE, LOCALES, PACKS, type Locale } from "../../src/i18n/languages.generated";
import { APPROVAL, SPLIT_HOURS, strings } from "./client";

/** The site's wording in its default language. */
const ui = strings(DEFAULT_LOCALE);

// The site's first language after the default one, if there is one.
const OTHER: Locale | undefined = LOCALES.find((locale) => locale !== DEFAULT_LOCALE);

// The owner area on a phone: login with password and app code, then every
// admin page. The staff account is made up for the test and removed after.

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 }, locale: PACKS[DEFAULT_LOCALE].formats, hasTouch: true });

const databaseUrl = process.env.DATABASE_URL ?? DEV_DATABASE_URL;
const EMAIL = `e2e-${Date.now()}@example.test`;
// A made-up password for the test account only.
const PASSWORD = "e2e-password-not-real";
const SECRET = generateSecret();

async function sql<Row extends pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<Row[]> {
  const client = new pg.Client({ connectionString: databaseUrl, options: searchPathOption() });
  await client.connect();
  try {
    return (await client.query<Row>(text, params)).rows;
  } finally {
    await client.end();
  }
}

test.beforeAll(async () => {
  await sql("insert into staff (email, password_hash, totp_secret) values ($1, $2, $3)", [
    EMAIL,
    await argon2.hash(PASSWORD, { type: argon2.argon2id }),
    SECRET,
  ]);
});

// Repeated local runs would otherwise reach the per-address login limit.
test.beforeEach(async () => {
  await sql("delete from rate_limits where key like 'login:%'");
});

test.afterAll(async () => {
  await sql("delete from staff where email = $1", [EMAIL]);
  await sql("delete from fake_messages where recipient = $1", [EMAIL]);
});

async function login(page: Page, account: { email: string; secret: string } = { email: EMAIL, secret: SECRET }) {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  const code = page.locator('input[name="code"]');
  await expect(code).toBeVisible();
  // Wait for a fresh time step, so this code was not used by an earlier test.
  const step = Math.floor(Date.now() / 30_000);
  await sql("update staff set totp_last_step = $2 where email = $1", [account.email, step - 1]);
  await code.fill(await generate({ secret: account.secret }));
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function noSideScroll(page: Page) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (wide) {
    const info = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      return [
        location.pathname,
        ...[...document.querySelectorAll("body *")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.right > w + 1 || r.left < -1;
          })
          .slice(0, 8)
          .map(
            (el) =>
              `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().left)}..${Math.round(el.getBoundingClientRect().right)}`,
          ),
      ];
    });
    console.log("WIDE", JSON.stringify(info, null, 1));
  }
  expect(wide).toBe(false);
}

test("admin pages need a login", async ({ page }) => {
  for (const path of ["/admin", "/admin/calendar", "/admin/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login/);
  }
  const feed = await page.request.get("/api/admin/bookings?start=2026-01-01T00:00:00Z&end=2026-01-02T00:00:00Z");
  expect(feed.status()).toBe(401);
});

test("a wrong app code does not log in", async ({ page }) => {
  await page.goto("/admin/login");
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  await page.locator('input[name="code"]').fill("000000");
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("the owner can log in with a code sent to her email instead", async ({ page }) => {
  await page.goto(`/lang/${DEFAULT_LOCALE}?back=/admin/login`);
  await page.getByRole("link", { name: ui["login.emailOption"] }).click();
  await expect(page).toHaveURL(/step=email/);
  await page.locator('input[name="email"]').fill(EMAIL.toUpperCase());
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  await expect(page).toHaveURL(/step=emailcode/);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);
  const [message] = await sql<{ body: string }>(
    "select body from fake_messages where recipient = $1 and template_key = 'staff_code' order by id desc limit 1",
    [EMAIL],
  );
  const code = /(\d{6})/.exec(message?.body ?? "")?.[1] ?? "";
  await page.locator('input[name="code"]').fill(code);
  await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("the owner who forgot the password sets a new one with a code by email", async ({ page }) => {
  // Its own account, so the other tests keep their password.
  const email = `e2e-reset-${Date.now()}@example.test`;
  const secret = generateSecret();
  // Made-up passwords for the test account only.
  const fresh = "e2e-new-password-not-real";
  await sql("insert into staff (email, password_hash, totp_secret) values ($1, $2, $3)", [
    email,
    await argon2.hash(PASSWORD, { type: argon2.argon2id }),
    secret,
  ]);
  try {
    await page.goto(`/lang/${DEFAULT_LOCALE}?back=/admin/login`);
    await page.getByRole("link", { name: ui["login.forgot"] }).click();
    await expect(page).toHaveURL(/step=reset/);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
    await expect(page).toHaveURL(/step=resetcode/);
    await noSideScroll(page);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);
    const [message] = await sql<{ body: string }>(
      "select body from fake_messages where recipient = $1 and template_key = 'staff_reset' order by id desc limit 1",
      [email],
    );
    const code = /(\d{6})/.exec(message?.body ?? "")?.[1] ?? "";
    await page.locator('input[name="code"]').fill(code);
    await page.locator('input[name="password"]').fill(fresh);
    await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/login\?ok=reset/);
    await expect(page.getByRole("status")).toContainText(ui["login.ok.reset"]);

    // The old password no longer works; the new one does, with the app code as before.
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
    await expect(page).toHaveURL(/error=Wrong/);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(fresh);
    await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
    await page.locator('input[name="code"]').fill(await generate({ secret }));
    await page.locator('form[action="/api/admin/auth"] button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin$/);
  } finally {
    await sql("delete from staff where email = $1", [email]);
    await sql("delete from fake_messages where recipient = $1", [email]);
  }
});

test("the owner logs in and every admin page works on a phone", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { level: 1, name: ui["admin.nav.today"] })).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);

  for (const [path, heading] of [
    ["/admin/calendar", ui["admin.nav.calendar"]],
    ["/admin/inbox", ui["admin.nav.inbox"]],
    ["/admin/customers", ui["admin.nav.customers"]],
    ["/admin/catalog", ui["admin.nav.catalog"]],
    ["/admin/hours", ui["admin.nav.hours"]],
    ["/admin/settings", ui["admin.nav.settings"]],
    ["/admin/stats", ui["admin.nav.stats"]],
    ["/admin/staff", ui["admin.nav.staff"]],
    ["/admin/bookings", ui["admin.nav.bookings"]],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await noSideScroll(page);
  }
});

test("the customers page lists customers without a search, and the search narrows it", async ({ page }) => {
  const t = strings(DEFAULT_LOCALE);
  const name = `e2e listed customer ${Date.now()}`;
  const [customer] = await sql<{ id: string }>("insert into customers (display_name, source) values ($1, 'owner') returning id", [name]);
  try {
    await login(page);
    // Sorted by name, so a fresh customer with no visit is easy to reach on the first pages.
    await page.goto(`/admin/customers?sort=name&q=${encodeURIComponent(name)}`);
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();

    await page.goto("/admin/customers");
    await expect(page.locator('a[href^="/admin/customers/"]').first()).toBeVisible();
    await noSideScroll(page);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    await page.getByRole("searchbox").fill("no customer has this name");
    await page.getByRole("button", { name: t["customers.find"]! }).click();
    await expect(page.getByText(t["customers.none"]!)).toBeVisible();
  } finally {
    await sql("delete from customers where id = $1", [customer!.id]);
  }
});

test("the owner deletes past bookings in bulk, finds them under deleted, and restores them (R2)", async ({ page }) => {
  const name = `e2e bulk ${Date.now()}`;
  const [customer] = await sql<{ id: string }>("insert into customers (display_name, source) values ($1, 'owner') returning id", [name]);
  // Two visits that are over, a day ago, at their own minutes.
  const [first, second] = [1, 2].map((minute) => new Date(Date.now() - 86_400_000 + minute * 60_000));
  await sql(
    `insert into appointments (customer_id, starts_at, ends_at, status, created_by)
     values ($1, $2, $2::timestamptz + interval '1 minute', 'completed', 'owner'),
            ($1, $3, $3::timestamptz + interval '1 minute', 'completed', 'owner')`,
    [customer!.id, first, second],
  );
  try {
    await login(page);
    await page.goto("/admin/bookings?view=past");
    const rows = page.getByRole("checkbox", { name });
    await expect(rows).toHaveCount(2);
    await rows.nth(0).check();
    await rows.nth(1).check();
    // The number is wrapped for right-to-left text, so only the digit is looked for.
    await expect(page.getByText(new RegExp(`${ui["bulk.picked"]!.split("{count}")[0]}.*2`))).toBeVisible();
    await page.getByRole("button", { name: ui["bookings.archive"], exact: true }).click();
    await page.getByRole("button", { name: ui["bulk.yes"] }).click();
    await expect(page).toHaveURL(/ok=bulk\.archived/);
    await expect(page.getByRole("checkbox", { name })).toHaveCount(0);

    await page.goto("/admin/bookings?view=archived");
    await expect(page.getByRole("checkbox", { name })).toHaveCount(2);
    await expect(page.getByText(ui["bookings.goneOn"]!).first()).toBeVisible();
    await noSideScroll(page);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    await page.getByRole("checkbox", { name: ui["bulk.all"] }).check();
    await page.getByRole("button", { name: ui["bookings.restore"], exact: true }).click();
    await page.getByRole("button", { name: ui["bulk.yes"] }).click();
    await expect(page).toHaveURL(/ok=bulk\.restored/);
    await page.goto("/admin/bookings?view=past");
    await expect(page.getByRole("checkbox", { name })).toHaveCount(2);
  } finally {
    await sql("delete from appointments where customer_id = $1", [customer!.id]);
    await sql("delete from customers where id = $1", [customer!.id]);
  }
});

test("the calendar shows the day in Hebrew, right to left", async ({ page }) => {
  await login(page);
  await page.goto("/admin/calendar");
  const calendar = page.locator(".admin-calendar");
  await expect(calendar).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  // The day's title comes from the calendar once it has rendered.
  await expect(page.locator(".cal-title")).toHaveText(/\d/);
  await expect(page.getByRole("button", { name: ui["cal.day"], exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: ui["cal.week"], exact: true }).click();
  await expect(page.getByRole("button", { name: ui["cal.week"], exact: true })).toHaveAttribute("aria-pressed", "true");
  // The month shows whole weeks; a click on a day opens that day.
  await page.getByRole("button", { name: ui["cal.month"], exact: true }).click();
  await expect(page.getByRole("button", { name: ui["cal.month"], exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".cal-day").first()).toBeVisible();
  await page.locator(".cal-day").nth(10).click();
  await expect(page.getByRole("button", { name: ui["cal.day"], exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("each admin page renews the session cookie for another 30 days", async ({ page }) => {
  await login(page);
  const response = await page.goto("/admin/calendar");
  const cookies = (await response!.headersArray()).filter((header) => header.name.toLowerCase() === "set-cookie");
  const session = cookies.find((header) => header.value.startsWith("bk_admin="));
  expect(session?.value).toMatch(/Max-Age=2592000/i);
});

test("a settings change is saved and shown again", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settings");
  const field = page.locator('input[name="booking.holdMin"]');
  const before = await field.inputValue();
  await field.fill("12");
  await field.locator("xpath=ancestor::form").locator('button[type="submit"]').click();
  await expect(page.getByRole("status")).toContainText(ui["settings.saved"]);
  await expect(page.locator('input[name="booking.holdMin"]')).toHaveValue("12");
  await sql("delete from settings where key = 'booking.holdMin'");
  expect(before).toBe("10");
});

test("the stats screen shows the period's numbers in both languages and passes axe", async ({ page }) => {
  await login(page);
  await page.goto("/admin/stats?days=7");
  await expect(page.getByRole("heading", { level: 1, name: ui["stats.title"] })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(ui["stats.days"].replace("{n}", "7").replace(/\s+/g, "\\W*")) })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText(ui["stats.bookings"], { exact: true })).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);
  await noSideScroll(page);

  if (OTHER) {
    const t = strings(OTHER);
    await page.goto(`/lang/${OTHER}?back=/admin/stats?days=90`);
    await expect(page.getByRole("heading", { level: 1, name: t["stats.title"] })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(t["stats.days"].replace("{n}", "90").replace(/\s+/g, "\\W*")) })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: t["stats.weekly"] })).toBeVisible();
    const axeOther = await new AxeBuilder({ page }).analyze();
    expect(axeOther.violations.map((violation) => violation.id)).toEqual([]);
    await page.goto(`/lang/${DEFAULT_LOCALE}?back=/admin`);
  }
});

const photo = async (name: string, background: string) => ({
  name,
  mimeType: "image/png",
  buffer: await sharp({ create: { width: 64, height: 64, channels: 3, background } }).png().toBuffer(),
});

test("the owner uploads several gallery photos with no text, and text stays optional", async ({ page }) => {
  const alt = `e2e gallery ${Date.now()}`;
  const upload = page.locator('form[action="/api/admin/gallery"] button[type="submit"]');
  const [{ last }] = (await sql<{ last: string }>("select coalesce(max(id), 0) as last from gallery_images")) as [{ last: string }];
  const added = () =>
    sql<{ alt_he: string; alt_en: string | null }>(
      `select g.alt_he, (select t.value from content_translations t
         where t.entity = 'gallery_image' and t.entity_key = g.id::text and t.field = 'alt' and t.locale = $2) as alt_en
       from gallery_images g where g.id > $1 order by g.id`,
      [last, OTHER ?? ""],
    );
  await login(page);
  await page.goto("/admin/catalog#gallery");
  await expect(page.getByText("הסכמה")).toHaveCount(0);
  try {
    await expect(page.locator('input[name="alt"]')).toBeHidden();
    const file = page.locator('input[name="file"]');
    await expect(file).toHaveAttribute("multiple", "");
    await file.setInputFiles([await photo("a.png", "#a86"), await photo("b.png", "#68a"), await photo("c.png", "#6a8")]);
    await upload.click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    await expect(page.getByAltText(ui["gallery.defaultAlt"]!)).not.toHaveCount(0);
    expect(await added()).toHaveLength(3);
    // The standard description in the default language, and in the other language when the site has one.
    expect((await added())[0]).toEqual({ alt_he: ui["gallery.defaultAlt"], alt_en: OTHER ? strings(OTHER)["gallery.defaultAlt"] : null });
    await noSideScroll(page);

    // With the box ticked the text is kept; one bad file is named and the good one stays.
    await page.getByLabel(ui["catalog.addText"]).check();
    await page.locator('input[name="alt"]').fill(alt);
    await page.locator('input[name="file"]').setInputFiles([
      await photo("good.png", "#86a"),
      { name: "bad.png", mimeType: "image/png", buffer: Buffer.from("not an image") },
    ]);
    await upload.click();
    await expect(page.getByRole("alert").filter({ hasText: "bad.png" })).toBeVisible();
    await expect(page.getByAltText(alt)).toHaveCount(1);

    await page.goto("/gallery");
    await expect(page.getByAltText(alt)).toHaveCount(1);
  } finally {
    await sql("delete from gallery_images where id > $1", [last]);
  }
});

test("the owner sets the home page cover photo and removes it", async ({ page }) => {
  const cover = () => page.locator("section[aria-labelledby='hero-title'] img[src*='/site/']");
  const form = page.locator('form:has(input[name="action"][value="profile"])');
  await login(page);
  try {
    await page.goto("/admin/catalog#profile");
    await form.locator('input[name="photo"]').setInputFiles(await photo("cover.png", "#a86"));
    await form.locator('button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    await page.goto("/");
    await expect(cover()).toHaveCount(1);

    await page.goto("/admin/catalog#profile");
    await form.getByLabel(ui["catalog.removePhoto"]).check();
    await form.locator('button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    await page.goto("/");
    await expect(cover()).toHaveCount(0);
  } finally {
    await sql("update business_profile set cover_key = null");
  }
});

test("the owner uploads a logo, which takes the place of the mark in the header, and removes it", async ({ page }) => {
  const logo = () => page.locator("header img[src*='/site/']");
  const form = page.locator('form:has(input[name="action"][value="profile"])');
  await login(page);
  try {
    await page.goto("/admin/catalog#profile");
    await form.locator('input[name="logo"]').setInputFiles(await photo("logo.png", "#68a"));
    await form.locator('button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    await page.goto("/");
    await expect(logo()).toHaveCount(1);

    await page.goto("/admin/catalog#profile");
    await form.locator('input[name="removeLogo"]').check();
    await form.locator('button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    await page.goto("/");
    await expect(logo()).toHaveCount(0);
  } finally {
    await sql("update business_profile set logo_key = null");
  }
});

test("the owner adds a second opening range to a day, and the site lists both", async ({ page }) => {
  test.skip(!SPLIT_HOURS, "a second range a day belongs to the split-hours extension");
  const t = strings(DEFAULT_LOCALE);
  // The client's own Monday: the second range starts an hour after it closes.
  const day = seed.opening_hours.find((hours) => hours.weekday === 1)!;
  test.skip(day.closed, "the client's seed has Monday closed");
  const at = (time: string, hours: number) => `${String(Number(time.slice(0, 2)) + hours).padStart(2, "0")}${time.slice(2)}`;
  const [opens, closes] = [day.opens!, day.closes!];
  const [opens2, closes2, clash] = [at(closes, 1), at(closes, 2), at(opens, 1)];
  const monday = () => page.getByRole("group", { name: t["day.1"]! });
  const save = () => page.locator('section[aria-labelledby="weekly"]').getByRole("button", { name: t["admin.save"]! }).click();
  await login(page);
  // Late in the evening, after the seeded closing time, so no other test's free times move.
  await page.goto("/admin/hours");
  await monday().getByLabel(t["hours.split"]!).check();
  await monday().getByLabel(t["hours.opens2"]!).selectOption(opens2);
  await monday().getByLabel(t["hours.closes2"]!).selectOption(closes2);
  await save();
  await expect(monday().getByLabel(t["hours.split"]!)).toBeChecked();
  await page.goto("/hours");
  const row = page.getByRole("row", { name: new RegExp(t["day.1"]!) });
  await expect(row).toContainText(opens);
  await expect(row).toContainText(opens2);

  // A second range that starts before the first one closes is refused.
  await page.goto("/admin/hours");
  await monday().getByLabel(t["hours.opens2"]!).selectOption(clash);
  await save();
  await expect(page.getByText(t["admin.error.invalid"]!)).toBeVisible();
  await page.goto("/hours");
  await expect(row).toContainText(opens2);

  await page.goto("/admin/hours");
  await monday().getByLabel(t["hours.split"]!).uncheck();
  await save();
  await page.goto("/hours");
  await expect(row).toContainText(opens);
  await expect(row).not.toContainText(opens2);
});

test("the owner approves one booking request and refuses another with a reason", async ({ page }) => {
  test.skip(!APPROVAL, "booking requests belong to the approval extension");
  const t = strings(DEFAULT_LOCALE);
  const stamp = Date.now();
  const names = { yes: `e2e request yes ${stamp}`, no: `e2e request no ${stamp}` };
  const reason = `e2e reason ${stamp}`;
  // Far ahead and at night, so no other test's free times or bookings meet these.
  const start = (days: number) => {
    const at = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 10 + days, 1, 0));
    return [at.toISOString(), new Date(at.getTime() + 30 * 60_000).toISOString()];
  };
  const [service] = await sql<{ id: string }>("select id from services order by id limit 1");
  const ids: Record<string, string> = {};
  const customers: string[] = [];
  for (const [index, key] of (["yes", "no"] as const).entries()) {
    const [customer] = await sql<{ id: string }>("insert into customers (display_name, source) values ($1, 'online') returning id", [names[key]]);
    customers.push(customer!.id);
    const [from, to] = start(index);
    const [row] = await sql<{ id: string }>(
      "insert into appointments (customer_id, starts_at, ends_at, status, created_by) values ($1, $2, $3, 'pending', 'customer') returning id",
      [customer!.id, from, to],
    );
    ids[key] = row!.id;
    await sql("insert into appointment_lines (appointment_id, position, service_id, duration_min, price_from_agorot) values ($1, 1, $2, 30, 0)", [
      row!.id,
      service!.id,
    ]);
  }
  const status = async (id: string) => (await sql<{ status: string }>("select status from appointments where id = $1", [id]))[0]?.status;
  const card = (name: string) => page.getByRole("listitem").filter({ hasText: name });
  try {
    await login(page);
    // The today page lists them first, with a link to the screen of their own.
    await expect(card(names.yes)).toBeVisible();
    await page.goto("/admin/x/requests");
    await noSideScroll(page);
    await expect(card(names.no)).toBeVisible();

    await card(names.yes).getByRole("button", { name: t["requests.approve"]! }).click();
    await expect(page.getByText(t["requests.approved"]!)).toBeVisible();
    await expect(card(names.yes)).toHaveCount(0);
    expect(await status(ids.yes!)).toBe("confirmed");

    await card(names.no).getByLabel(t["requests.refuseReason"]!).fill(reason);
    await card(names.no).getByRole("button", { name: t["requests.refuse"]! }).click();
    await expect(page.getByText(t["requests.refused"]!)).toBeVisible();
    await expect(card(names.no)).toHaveCount(0);
    expect(await status(ids.no!)).toBe("cancelled");
    expect(await sql("select outcome, reason from booking_requests where appointment_id = $1", [ids.no])).toEqual([{ outcome: "refused", reason }]);
  } finally {
    await sql("delete from message_outbox where appointment_id = any($1::bigint[])", [Object.values(ids)]);
    await sql("delete from appointments where id = any($1::bigint[])", [Object.values(ids)]);
    await sql("delete from customers where id = any($1::bigint[])", [customers]);
  }
});

test("the owner adds, replaces and removes a product photo", async ({ page }) => {
  const name = `e2e product ${Date.now()}`;
  const imageKey = async () => (await sql<{ image_key: string | null }>("select image_key from products where name_he = $1", [name]))[0]?.image_key;
  await login(page);
  await page.goto("/admin/catalog#products");
  const added = page.locator("#products").locator("xpath=ancestor::section").locator("details").last();
  await added.locator("summary").click();
  await added.locator('input[name="name"]').fill(name);
  await added.locator('input[name="price"]').fill("20");
  await added.locator('input[name="photo"]').setInputFiles(await photo("p.png", "#a86"));
  await added.getByRole("button", { name: ui["admin.add"] }).click();
  await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
  try {
    const first = await imageKey();
    expect(first).toMatch(/^products\/.+\.webp$/);

    const item = page.locator("details").filter({ hasText: name });
    await item.locator("summary").click();
    await item.locator('input[name="photo"]').setInputFiles(await photo("q.png", "#68a"));
    await item.getByRole("button", { name: ui["admin.save"] }).click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    const second = await imageKey();
    expect(second).toMatch(/^products\//);
    expect(second).not.toBe(first);

    // Saving other fields keeps the photo.
    await item.locator("summary").click();
    await item.getByRole("button", { name: ui["admin.save"] }).click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    expect(await imageKey()).toBe(second);

    await item.locator("summary").click();
    await item.getByLabel(ui["catalog.removePhoto"]).check();
    await item.getByRole("button", { name: ui["admin.save"] }).click();
    await expect(page.getByRole("status").filter({ hasText: ui["admin.saved"] })).toBeVisible();
    expect(await imageKey()).toBeNull();
  } finally {
    await sql("delete from products where name_he = $1", [name]);
  }
});

test("a reception user sees only what the role allows, and is refused settings even by address", async ({ page }) => {
  const email = `e2e-reception-${Date.now()}@example.test`;
  const secret = generateSecret();
  await sql("insert into staff (email, password_hash, totp_secret, role) values ($1, $2, $3, 'reception')", [
    email,
    await argon2.hash(PASSWORD, { type: argon2.argon2id }),
    secret,
  ]);
  try {
    await login(page, { email, secret });
    const menu = page.getByRole("navigation", { name: ui["admin.navLabel"] });
    await expect(menu.getByRole("link", { name: ui["admin.nav.calendar"] })).toBeVisible();
    await expect(menu.getByRole("link", { name: ui["admin.nav.settings"] })).toHaveCount(0);
    await expect(menu.getByRole("link", { name: ui["admin.nav.staff"] })).toHaveCount(0);

    for (const path of ["/admin/settings", "/admin/staff", "/admin/stats", "/admin/hours"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\?error=forbidden/);
    }
    await expect(page.getByText(ui["admin.error.forbidden"])).toBeVisible();

    // The server refuses the action itself, with a valid form.
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === "bk_csrf")?.value ?? "";
    const response = await page.request.post("/api/admin/settings", {
      form: { csrf, action: "save", keys: "booking.gapMin", "booking.gapMin": "5" },
      headers: { accept: "application/json" },
    });
    expect(response.status()).toBe(403);
    const exported = await page.request.get("/api/admin/customers/export?id=1");
    expect(exported.status()).toBe(403);
    // Reception may cancel but not delete bookings.
    const archived = await page.request.post("/api/admin/bookings", {
      form: { csrf, action: "archive", ids: "1" },
      headers: { accept: "application/json" },
    });
    expect(archived.status()).toBe(403);
  } finally {
    await sql("delete from staff where email = $1", [email]);
  }
});

test("the owner invites someone, who joins with the link and gets the role", async ({ page }) => {
  const email = `e2e-invite-${Date.now()}@example.test`;
  // A made-up password for the test account only.
  const password = "e2e-invited-password-not-real";
  try {
    await login(page);
    await page.goto("/admin/staff");
    await page.locator('form[action="/api/admin/staff"] input[name="email"]').fill(email);
    await page.locator("#invite-role").selectOption("viewer");
    await page.getByRole("button", { name: ui["staff.sendInvite"] }).click();
    await expect(page).toHaveURL(/ok=staff\.invited/);
    const link = await page.locator("#invite-link").inputValue();
    expect(link).toMatch(/\/admin\/invite\/[\w-]{20,}$/);
    await expect(page.getByText(email)).toBeVisible();
    await noSideScroll(page);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    // The invited person, on another device: no session, only the link.
    await page.context().clearCookies();
    await page.goto(new URL(link).pathname);
    await expect(page.getByRole("heading", { level: 1, name: ui["invite.title"] })).toBeVisible();
    await noSideScroll(page);
    const inviteAxe = await new AxeBuilder({ page }).analyze();
    expect(inviteAxe.violations.map((violation) => violation.id)).toEqual([]);
    const key = (await page.locator("p.font-mono").innerText()).replace(/\s/g, "");
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="code"]').fill(await generate({ secret: key }));
    await page.getByRole("button", { name: ui["invite.join"] }).click();
    await expect(page).toHaveURL(/\/admin\?ok=staff\.welcome/);
    const menu = page.getByRole("navigation", { name: ui["admin.navLabel"] });
    await expect(menu.getByRole("link", { name: ui["admin.nav.stats"] })).toBeVisible();
    await expect(menu.getByRole("link", { name: ui["admin.nav.settings"] })).toHaveCount(0);
    expect(await sql("select role from staff where email = $1", [email])).toEqual([{ role: "viewer" }]);

    // The link works once.
    await page.context().clearCookies();
    await page.goto(new URL(link).pathname);
    await expect(page.getByText(ui["invite.gone"])).toBeVisible();
  } finally {
    await sql("delete from staff where email = $1", [email]);
    await sql("delete from staff_invites where email = $1", [email]);
    await sql("delete from fake_messages where recipient = $1", [email]);
  }
});
