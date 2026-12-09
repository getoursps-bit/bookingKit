import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { SEED as seed } from "../../db/seed/structure";
import { searchPathOption } from "../../src/core/platform/db-schema";
import { DEV_DATABASE_URL } from "../setup/dev-db";
import { DEFAULT_LOCALE, LOCALES, PACKS, type Locale } from "../../src/i18n/languages.generated";
import { CONTENT } from "../../src/i18n/packs.generated";
import { AI, lead, PETS, sharedStart, strings } from "./client";

/** The site's wording in its default language. */
const ui = strings(DEFAULT_LOCALE);
/** How every confirmation message starts. */
const CONFIRMED = sharedStart(ui["manage.confirmed"], ui["manage.confirmedEmail"], ui["manage.confirmedWhatsapp"]);

// The site's first language after the default one, if there is one; these tests take it as the "other" language.
const OTHER: Locale | undefined = LOCALES.find((locale) => locale !== DEFAULT_LOCALE);
const other = OTHER ? strings(OTHER) : null;
/** The text before a placeholder, for matching a message that carries a value. */
const before = (text: string, placeholder: string) => text.split(placeholder)[0]!.trim();

// The booking flow end to end, on a phone-size screen with fake providers and
// the seeded database. Every customer here uses a random number from the
// fictional 0555 range and is removed afterwards.

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 }, locale: PACKS[DEFAULT_LOCALE].formats, hasTouch: true });

const databaseUrl = process.env.DATABASE_URL ?? DEV_DATABASE_URL;
const TEST_PREFIX = "+9725559";

async function sql<Row extends pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<Row[]> {
  const client = new pg.Client({ connectionString: databaseUrl, options: searchPathOption() });
  await client.connect();
  try {
    return (await client.query<Row>(text, params)).rows;
  } finally {
    await client.end();
  }
}

async function setSetting(key: string, value: unknown | null) {
  if (value === null) await sql("delete from settings where key = $1", [key]);
  else
    await sql(
      "insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value",
      [key, JSON.stringify(value)],
    );
}

/** A fresh fictional customer: local number as typed, its E.164 form, and its own client address. */
function customer() {
  const tail = String(Math.floor(Math.random() * 100_000)).padStart(5, "0");
  return {
    local: `055-59${tail}`,
    e164: `${TEST_PREFIX}${tail}`,
    address: `198.51.100.${Math.floor(Math.random() * 250) + 1}-${tail}`,
  };
}

async function latestMessage(recipient: string, templateKey: string) {
  await expect
    .poll(
      async () =>
        (await sql("select 1 from fake_messages where recipient = $1 and template_key = $2", [recipient, templateKey]))
          .length,
    )
    .toBeGreaterThan(0);
  const [row] = await sql<{ body: string; channel: string }>(
    "select body, channel from fake_messages where recipient = $1 and template_key = $2 order by id desc limit 1",
    [recipient, templateKey],
  );
  return row!;
}

async function codeFor(recipient: string): Promise<string> {
  const { body } = await latestMessage(recipient, "code");
  return /(\d{6})/.exec(body)![1]!;
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

async function newCustomerPage(browser: Browser, address: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: PACKS[DEFAULT_LOCALE].formats,
    extraHTTPHeaders: { "x-forwarded-for": address },
  });
  return context.newPage();
}

// The service the tests book: a small dog's care where the client has the
// kit's grooming services, else the client's first service that books online.
const SMALL_DOG = (CONTENT[DEFAULT_LOCALE].service as Record<string, { name: string }>)[
  seed.services.some((service) => service.key === "dog_small") ? "dog_small" : seed.services.find((service) => service.bookable_online)!.key
]!.name;
const CAT = ui["pets.cat"]!;

/** The button that chooses a service. */
function serviceButton(page: Page, service: string, label = ui["home.choose"]) {
  return page.getByRole("button", { name: new RegExp(`^${label}\\s*: ${service}$`) });
}

/** Chooses the service with the keyboard; one pet per booking, so the time step follows with it shown. */
async function chooseService(page: Page, service: string) {
  await serviceButton(page, service).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/step=time/);
  await expect(page.getByText(service, { exact: true })).toBeVisible();
}

/**
 * Fills one pet's details on the details step with the keyboard: name, vet, and the vaccination certificate box.
 * A client without the pets extension asks nothing about a line.
 */
async function fillPet(page: Page, index: number, name: string) {
  if (!PETS) return;
  await page.locator(`#pet-${index}-name`).focus();
  await page.keyboard.type(name);
  await page.locator(`#pet-${index}-vet`).focus();
  await page.keyboard.type("מרפאת בדיקה");
  await page.locator(`#pet-${index}-vaccines`).focus();
  await page.keyboard.press("Space");
  await expect(page.locator(`#pet-${index}-vaccines`)).toBeChecked();
}

async function pressButton(page: Page, name: string | RegExp) {
  await page.getByRole("button", { name }).first().focus();
  await page.keyboard.press("Enter");
}

/** Service → time → details, ending on the code step (or wherever the hold sends us). */
async function reachCode(page: Page, who: ReturnType<typeof customer>, opts: { email?: string; slot?: string } = {}) {
  await page.goto("/book");
  await chooseService(page, SMALL_DOG);
  if (opts.slot) {
    await page.getByRole("button", { name: opts.slot }).first().focus();
    await page.keyboard.press("Enter");
  } else {
    await pressButton(page, ui["time.takeFirst"]);
  }
  await expect(page).toHaveURL(/step=contact/);
  await fillPet(page, 0, "רקס");
  await page.getByLabel(ui["contact.name"]).fill("לקוח בדיקה");
  await page.getByLabel(ui["contact.phone"]).fill(who.local);
  if (opts.email) await page.getByLabel(ui["contact.email"]).fill(opts.email);
  // The form must have been open for a few seconds (bot check).
  await page.waitForTimeout(3_200);
  await pressButton(page, ui["contact.submit"]);
}

test.afterAll(async () => {
  await sql(`delete from appointments where customer_id in (select id from customers where phone_e164 like $1)`, [
    `${TEST_PREFIX}%`,
  ]);
  await sql("delete from customers where phone_e164 like $1", [`${TEST_PREFIX}%`]);
  await sql("delete from fake_messages where recipient like $1 or recipient like '%@example.com'", [`${TEST_PREFIX}%`]);
});

test("a new customer books a dog with the keyboard, then moves and cancels from the private link", async ({
  browser,
}) => {
  const who = customer();
  const page = await newCustomerPage(browser, who.address);

  await page.goto("/book");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await axe(page);
  await chooseService(page, SMALL_DOG);
  await expect(page.getByText(lead(ui["time.length"]))).toBeVisible();
  await axe(page);
  await pressButton(page, ui["time.takeFirst"]);

  await expect(page).toHaveURL(/step=contact/);
  await axe(page);
  // The pets' details come last, just before the code.
  await fillPet(page, 0, "רקס");
  await page.getByLabel(ui["contact.name"]).focus();
  await page.keyboard.type("לקוח בדיקה");
  await page.keyboard.press("Tab");
  await page.keyboard.type(who.local);
  await page.waitForTimeout(3_200);
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/step=code/);
  // The step names where the code went: WhatsApp, to the number's last four digits.
  await expect(page.getByText(lead(ui["code.sentWhatsappTo"]))).toContainText(who.e164.slice(-4));
  await axe(page);
  await page.getByLabel(ui["code.label"]).focus();
  await page.keyboard.type(await codeFor(who.e164));
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/b\/[\w-]+\?new=1/);
  await expect(page.getByText(CONFIRMED)).toContainText(who.e164.slice(-4));
  if (PETS) await expect(page.getByText("רקס", { exact: false })).toBeVisible();
  await axe(page);

  // The confirmation and the reminder wait in the outbox for the worker.
  const queued = await sql<{ kind: string }>(
    `select o.kind from message_outbox o join appointments a on a.id = o.appointment_id
     join customers c on c.id = a.customer_id where c.phone_e164 = $1 order by o.id`,
    [who.e164],
  );
  expect(queued.map((row) => row.kind)).toEqual(expect.arrayContaining(["code", "confirmation", "owner_alert"]));
  // Nothing in the outbox holds the private link.
  const token = new URL(page.url()).pathname.split("/").pop()!;
  expect(JSON.stringify(await sql("select data from message_outbox"))).not.toContain(token);

  // The first free time can be inside the change cutoff (12 hours) when the
  // tests run in the morning; changes are tested here, the cutoff below.
  await setSetting("booking.cutoffHours", 0);
  try {
    await page.reload();

    // Move: open the picker, take another free time.
    const before = await page.locator("dd time").getAttribute("datetime");
    await page.getByRole("link", { name: ui["manage.move"] }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: ui["manage.moveTitle"] })).toBeVisible();
    await axe(page);
    // The picker also lists the booking's own time (a move may overlap the old
    // slot); late in the day it can be the last or the only one, so skip it and,
    // if nothing else is left that day, open another open day.
    const otherTime = async () =>
      (
        await page
          .locator("#slots-title + form button")
          .evaluateAll((buttons) => buttons.map((button) => (button as HTMLButtonElement).value))
      )
        .filter((value) => new Date(value).getTime() !== new Date(before!).getTime())
        .pop();
    let other = await otherTime();
    if (!other) {
      await page.locator('a.day[data-status="available"]:not([aria-current])').first().click();
      // The day loads in place; wait for its times to replace the old ones.
      await expect.poll(otherTime).toBeDefined();
      other = await otherTime();
    }
    expect(other).toBeDefined();
    await page.locator(`#slots-title + form button[value="${other}"]`).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(ui["manage.moved"])).toBeVisible();
    expect(await page.locator("dd time").getAttribute("datetime")).not.toBe(before);

    // Cancel: the disclosure, then the confirm button.
    await page.getByText(ui["manage.cancel"], { exact: true }).focus();
    await page.keyboard.press("Enter");
    await pressButton(page, ui["manage.cancelConfirm"]);
    await expect(page).toHaveURL(/cancelled=1/);
    await expect(page.getByText(ui["book.cancelled"])).toBeVisible();

    // The link no longer works.
    await page.goto(`/b/${token}`);
    await expect(page.getByRole("heading", { name: ui["manage.gone"] })).toBeVisible();
  } finally {
    await setSetting("booking.cutoffHours", null);
  }
  await page.context().close();
});

test("after the cutoff the private link offers only a call", async ({ browser }) => {
  const who = customer();
  const page = await newCustomerPage(browser, who.address);
  await reachCode(page, who);
  await page.getByLabel(ui["code.label"]).fill(await codeFor(who.e164));
  await pressButton(page, ui["code.submit"]);
  await expect(page).toHaveURL(/\/b\//);
  await setSetting("booking.cutoffHours", 168);
  try {
    await page.reload();
    await expect(page.getByRole("link", { name: ui["manage.move"] })).toHaveCount(0);
    await expect(page.getByText(ui["manage.cancel"], { exact: true })).toHaveCount(0);
    await expect(page.getByText(lead(ui["manage.cutoff"]))).toBeVisible();
  } finally {
    await setSetting("booking.cutoffHours", null);
  }
  await page.context().close();
});

test("the code can be sent by email instead after 30 seconds", async ({ browser }) => {
  const who = customer();
  const email = `e2e-${Date.now()}@example.com`;
  const page = await newCustomerPage(browser, who.address);
  await page.clock.install();
  await reachCode(page, who, { email });
  await expect(page).toHaveURL(/step=code/);
  await expect(page.getByRole("button", { name: ui["code.byEmail"] })).toHaveCount(0);
  await page.clock.runFor(31_000);
  await pressButton(page, ui["code.byEmail"]);
  await expect(page).toHaveURL(/sent=email/);
  await expect(page.getByText(lead(ui["code.sentEmailTo"]))).toContainText("e***@example.com");
  const message = await latestMessage(email, "code");
  expect(message.channel).toBe("email");
  await page.getByLabel(ui["code.label"]).fill(/(\d{6})/.exec(message.body)![1]!);
  await pressButton(page, ui["code.submit"]);
  await expect(page.getByText(CONFIRMED)).toBeVisible();
  await page.context().close();
});

test("a landing page link for cats lists the cat services first", async ({ browser }) => {
  test.skip(!PETS, "the dog or cat filter belongs to the pets extension");
  const page = await newCustomerPage(browser, "10.9.0.42");
  await page.goto("/go/book?species=cat");
  await expect(page).toHaveURL(/\/book\?species=cat/);
  await expect(serviceButton(page, CAT, ui["home.choose"])).toBeVisible();
  await expect(serviceButton(page, SMALL_DOG, ui["home.choose"])).toHaveCount(0);
  await page.getByRole("link", { name: ui["service.showAll"] }).click();
  await expect(serviceButton(page, SMALL_DOG, ui["home.choose"])).toBeVisible();
  await page.context().close();
});

test("a service chosen on the site goes straight to the time, and its details are asked last", async ({ browser }) => {
  const page = await newCustomerPage(browser, "10.9.0.43");
  await page.goto("/services");
  await page
    .getByRole("link", { name: new RegExp(SMALL_DOG) })
    .first()
    .click();
  // One pet per booking: the time step, with the chosen service shown and a way to change it.
  await expect(page).toHaveURL(/step=time/);
  await expect(page.getByText(ui["time.service"])).toBeVisible();
  await expect(page.getByText(SMALL_DOG, { exact: true })).toBeVisible();
  await axe(page);
  await page.getByRole("link", { name: ui["time.changeService"] }).click();
  await expect(page).toHaveURL(/step=service/);
  // No list of chosen services and no "another pet" choice.
  await expect(page.getByRole("heading", { name: ui["service.chosen"] })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: strings(DEFAULT_LOCALE)["service.anotherTitle"]! })).toHaveCount(0);
  await expect(page.getByRole("button", { name: new RegExp(`^${ui["service.add"]}`) })).toHaveCount(0);
  await chooseService(page, SMALL_DOG);
  await pressButton(page, ui["time.takeFirst"]);
  await expect(page).toHaveURL(/step=contact/);
  if (!PETS) return void (await page.context().close());
  await expect(page.locator("#pet-0-vet")).toHaveAttribute("required", "");
  // The vaccination certificate is a yes or no, not a condition for booking.
  await expect(page.locator("#pet-0-vaccines")).not.toHaveAttribute("required", "");
  // A service for dogs only does not ask dog or cat.
  await expect(page.getByRole("radio", { name: ui["pets.dog"] })).toHaveCount(0);
  await page.context().close();
});

test("without an email given, the code step asks for one and sends the code there", async ({ browser }) => {
  const who = customer();
  const email = `e2e-late-${Date.now()}@example.com`;
  const page = await newCustomerPage(browser, who.address);
  await page.clock.install();
  await reachCode(page, who);
  await expect(page).toHaveURL(/step=code/);
  await page.clock.runFor(31_000);
  await page.getByLabel(ui["code.emailLabel"]).fill(email);
  await pressButton(page, ui["code.byEmail"]);
  await expect(page).toHaveURL(/sent=email/);
  const message = await latestMessage(email, "code");
  expect(message.channel).toBe("email");
  await page.getByLabel(ui["code.label"]).fill(/(\d{6})/.exec(message.body)![1]!);
  await pressButton(page, ui["code.submit"]);
  await expect(page.getByText(CONFIRMED)).toBeVisible();
  await page.context().close();
});

test("two customers race for one slot and one of them is told it was taken", async ({ browser }) => {
  const [a, b] = [customer(), customer()];
  const pageA = await newCustomerPage(browser, a.address);
  const pageB = await newCustomerPage(browser, b.address);

  // Both reach the contact step with the same time: the first free one.
  for (const [page, who] of [
    [pageA, a],
    [pageB, b],
  ] as const) {
    await page.goto("/book");
    await chooseService(page, SMALL_DOG);
    await page.getByRole("button", { name: ui["time.takeFirst"] }).click();
    await expect(page).toHaveURL(/step=contact/);
    await fillPet(page, 0, "רקס");
    await page.getByLabel(ui["contact.name"]).fill("לקוח מרוץ");
    await page.getByLabel(ui["contact.phone"]).fill(who.local);
  }
  await pageA.waitForTimeout(3_200);
  await Promise.all([pressButton(pageA, ui["contact.submit"]), pressButton(pageB, ui["contact.submit"])]);
  await Promise.all([pageA.waitForURL(/step=(code|time)/), pageB.waitForURL(/step=(code|time)/)]);

  const urls = [pageA.url(), pageB.url()];
  expect(urls.filter((url) => url.includes("step=code"))).toHaveLength(1);
  const lost = urls.find((url) => url.includes("step=time"))!;
  expect(lost).toMatch(/error=(SlotTaken|SlotUnavailable)/);
  await pageA.context().close();
  await pageB.context().close();
});

test("the booking page falls back to the phone when no code can be sent", async ({ browser }) => {
  const who = customer();
  await setSetting("cap.messagesMonthly", 0);
  const page = await newCustomerPage(browser, who.address);
  try {
    await reachCode(page, who);
    await expect(page).toHaveURL(/error=codeNoChannel/);
    await expect(page.getByText(ui["err.codeNoChannel"])).toBeVisible();
    await expect(page.getByLabel(ui["code.label"])).toHaveCount(0);
  } finally {
    await setSetting("cap.messagesMonthly", null);
  }
  await page.context().close();
});

test("with photo analysis on, a pet photo can be added and the suggestion corrected", async ({ browser }) => {
  test.skip(!PETS || !AI, "pet photos belong to the pets extension and need the ai extension");
  const who = customer();
  const page = await newCustomerPage(browser, who.address);
  await reachCode(page, who);
  await page.getByLabel(ui["code.label"]).fill(await codeFor(who.e164));
  await pressButton(page, ui["code.submit"]);
  await expect(page).toHaveURL(/\/b\//);
  await expect(page.getByRole("heading", { name: ui["manage.photos"] })).toHaveCount(0);

  await setSetting("ai.photo", true);
  try {
    await page.reload();
    await expect(page.getByRole("heading", { name: ui["manage.photos"] })).toBeVisible();
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#a86" } })
      .png()
      .toBuffer();
    await page.getByLabel(ui["manage.photoPick"]!).setInputFiles({ name: "rex.png", mimeType: "image/png", buffer: png });
    await pressButton(page, ui["manage.photoSend"]!);
    await expect(page.getByRole("status")).toContainText("התמונה התקבלה");
    await expect(page.getByText(ui["manage.photoWaiting"]!)).toBeVisible();

    // The worker is not part of this test; stand in for the finished analysis.
    await sql(
      `update ai_jobs set status = 'done', result = $2
       where kind = 'photo' and appointment_id in (select id from appointments where customer_id =
         (select id from customers where phone_e164 = $1))`,
      [who.e164, JSON.stringify({ species: "dog", breed: "פודל מעורב", coat: "תלתלי", condition: "tangled" })],
    );
    await page.reload();
    await expect(page.getByLabel(ui["manage.breed"]!)).toHaveValue("פודל מעורב");
    await expect(page.getByText(ui["manage.suggestionNote"]!)).toBeVisible();
    await page.getByLabel(ui["manage.condition"]!).selectOption("matted");
    await axe(page);
    await pressButton(page, ui["manage.accept"]!);
    await expect(page.getByText(/מצב פרווה שמור: קשרים/)).toBeVisible();
  } finally {
    await setSetting("ai.photo", null);
  }
  await page.context().close();
});

test("a visitor in the site's other language books in it and gets the code and messages in it", async ({ browser }) => {
  test.skip(!OTHER || !other, "a one-language site");
  const lang = OTHER!;
  const t = other!;
  const who = customer();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: lang,
    extraHTTPHeaders: { "x-forwarded-for": who.address },
  });
  const page = await context.newPage();

  await page.goto(`/${lang}/book`);
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await expect(page.locator("html")).toHaveAttribute("dir", PACKS[lang].dir);
  await axe(page);
  // A small dog's care when the client books pets, else the first service that books online.
  const names = CONTENT[lang].service as Record<string, { name: string }>;
  const service = names[PETS ? "dog_small" : seed.services.find((item) => item.bookable_online)!.key]!.name;
  await serviceButton(page, service, t["home.choose"]).click();

  // Every step stays under the language's prefix, form posts included.
  const step = (name: string) => new RegExp(`/${lang}/book\\?.*step=${name}`);
  await expect(page).toHaveURL(step("time"));
  await expect(page.getByText(service, { exact: true })).toBeVisible();
  await axe(page);
  await pressButton(page, t["time.takeFirst"]);
  await expect(page).toHaveURL(step("contact"));
  if (PETS) {
    await page.getByLabel(t["pets.name"]!).fill("Rex");
    await page.getByLabel(t["details.vet"]!).fill("Test Clinic");
    await page.getByLabel(t["details.vaccines"]!).check();
  }
  await page.getByLabel(t["contact.name"]).fill("Test Customer");
  await page.getByLabel(t["contact.phone"]).fill(who.local);
  await page.waitForTimeout(3_200);
  await pressButton(page, t["contact.submit"]);

  await expect(page).toHaveURL(step("code"));
  await expect(page.getByText(before(t["code.sentWhatsappTo"], "{to}"))).toContainText(who.e164.slice(-4));
  const { body } = await latestMessage(who.e164, "code");
  // The code message is in the language's own wording: the words after the code.
  expect(body).toContain(CONTENT[lang].message_template["code:messaging"].body.split("{code}")[1]!.replace(/^[.\s]+/, ""));
  await page.getByLabel(t["code.label"]).fill(/(\d{6})/.exec(body)![1]!);
  await page.getByLabel(t["code.label"]).press("Enter");

  await expect(page).toHaveURL(new RegExp(`/${lang}/b/[\\w-]+\\?new=1`));
  await expect(page.getByText(before(t["manage.confirmedWhatsapp"], "{to}"))).toContainText(who.e164.slice(-4));
  await axe(page);

  // The customer's language is saved, so the worker sends the confirmation and reminder in it.
  const [saved] = await sql<{ locale: string }>("select locale from customers where phone_e164 = $1", [who.e164]);
  expect(saved?.locale).toBe(lang);
  await context.close();
});

test("a phone with a verified email: the code goes there, and the new email replaces it after the code", async ({
  browser,
}) => {
  const who = customer();
  const oldEmail = `old-${Date.now()}@example.com`;
  const newEmail = `new-${Date.now()}@example.com`;

  // An earlier booking proved the old email.
  const first = await newCustomerPage(browser, who.address);
  await reachCode(first, who, { email: oldEmail });
  await first.getByLabel(ui["code.label"]).fill(await codeFor(who.e164));
  await pressButton(first, ui["code.submit"]);
  await expect(first.getByText(CONFIRMED)).toBeVisible();
  await sql("update customer_contacts set verified_at = now() where value = $1", [oldEmail]);
  await first.context().close();

  // A new browser, the same phone, another email.
  const page = await newCustomerPage(browser, `${who.address}9`);
  await reachCode(page, who, { email: newEmail });
  await expect(page).toHaveURL(/step=code/);
  await expect(page.getByText(lead(ui["code.emailOnFile"]))).toContainText("o***@example.com");
  const replace = page.getByRole("checkbox", { name: lead(ui["code.replaceEmail"]) });
  await expect(replace).toBeChecked();
  await axe(page);
  await page.getByLabel(ui["code.label"]).fill(await codeFor(who.e164));
  await pressButton(page, ui["code.submit"]);
  await expect(page.getByText(CONFIRMED)).toBeVisible();
  const emails = await sql<{ value: string }>(
    "select value from customer_contacts where kind = 'email' and customer_id = (select id from customers where phone_e164 = $1)",
    [who.e164],
  );
  expect(emails.map((row) => row.value)).toEqual([newEmail]);
  await page.context().close();
});

test("the home page's first free time opens the booking with that time offered", async ({ browser }) => {
  const page = await newCustomerPage(browser, "10.9.0.41");
  await page.goto("/");
  const free = page.getByRole("link", { name: lead(ui["home.firstFree"]) });
  const label = (await free.innerText()).trim();
  await free.click();
  await expect(page).toHaveURL(/\/book$/);
  await expect(page.getByText(lead(ui["book.pickedTime"]))).toBeVisible();
  // The home page works the time out for one small adult dog when the client books pets, else for the first service that books online.
  const first = seed.services.find((service) => service.bookable_online)!.key as keyof (typeof CONTENT)[typeof DEFAULT_LOCALE]["service"];
  await chooseService(page, PETS ? SMALL_DOG : CONTENT[DEFAULT_LOCALE].service[first].name);
  await expect(page.getByText(lead(ui["time.picked"]))).toBeVisible();
  // The offered time is the one the home page showed.
  const time = /\d{2}:\d{2}/.exec(label)![0];
  await expect(page.getByText(lead(ui["time.picked"]))).toContainText(time);
  await pressButton(page, ui["time.takeFirst"]);
  await expect(page).toHaveURL(/step=contact/);
  await page.context().close();
});
