import { afterEach, describe, expect, it } from "vitest";
import { testDbAvailable, withMigratedSchema } from "../setup/db";
import { resetConfigForTests } from "@/core/platform/config";
import { setupCode, setupCodeOk, setupOpen } from "@/core/platform/setup";
import { getSettings } from "@/core/platform/settings";
import { listServices } from "@/core/booking/catalog";
import { getBusinessProfile } from "@/core/website/content";
import { runSetup, SetupInput } from "@/core/website/setup";
import { LOCALES, mainLocale, setMainLocale } from "@/i18n/locales";

// The first-run setup page (D11, D12, D16, T30): the code, what one form sets, and that it closes once done.

const hasDb = await testDbAvailable();
// The last of the site's languages, so a site with two picks the one that is not client.json's default.
const LANGUAGE = LOCALES.at(-1)!;

const input = (overrides: Record<string, string> = {}) =>
  SetupInput.parse({
    name: "סטודיו בדיקה",
    language: LANGUAGE,
    type: "hair",
    colour: "violet",
    mark: "chat",
    ...overrides,
  });

afterEach(() => {
  delete process.env.SETUP_TOKEN;
  resetConfigForTests();
  setMainLocale(null);
});

describe("the setup code", () => {
  it("comes from SESSION_SECRET as XXXX-XXXX, and SETUP_TOKEN replaces it", () => {
    expect(setupCode()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(setupCode()).toBe(setupCode());
    expect(setupCodeOk(setupCode().toLowerCase().replace("-", " "))).toBe(true);
    expect(setupCodeOk("")).toBe(false);
    expect(setupCodeOk("AAAA-AAAA")).toBe(setupCode() === "AAAA-AAAA");
    process.env.SETUP_TOKEN = "my-own-token";
    expect(setupCode()).toBe("my-own-token");
    expect(setupCodeOk("MY OWN TOKEN")).toBe(true);
  });
});

describe("the setup form's input", () => {
  it("needs a name and a known language, and asks for no contact details or owner", () => {
    expect(SetupInput.safeParse({ ...input(), name: " " }).success).toBe(false);
    expect(SetupInput.safeParse({ ...input(), language: "xx" }).success).toBe(false);
    expect(Object.keys(input()).sort()).toEqual(["colour", "language", "mark", "name", "type"]);
  });
});

describe.skipIf(!hasDb)("running the setup", () => {
  it("sets the business, its main language, its type's services and hours, colour and mark, then closes", async () => {
    await withMigratedSchema(async (pool) => {
      expect(await setupOpen(pool)).toBe(true);
      const before = await getBusinessProfile(pool);
      expect(await runSetup(input(), pool)).toBe(true);

      // Contact details are left as they were, for the owner area.
      const profile = await getBusinessProfile(pool);
      expect([profile?.name, profile?.city, profile?.phoneE164]).toEqual(["סטודיו בדיקה", before?.city ?? null, before?.phoneE164 ?? null]);
      const settings = await getSettings(pool);
      expect([settings["brand.colour"], settings["brand.mark"], settings["site.language"]]).toEqual(["violet", "chat", LANGUAGE]);
      expect(mainLocale()).toBe(LANGUAGE);
      const active = await listServices({ activeOnly: true }, pool);
      expect(active.map((service) => service.durationMin)).toEqual([60, 30, 120, 45]);
      const { rows: hours } = await pool.query<{ closed: boolean }>("select closed from opening_hours order by weekday");
      expect(hours.map((day) => day.closed)).toEqual([false, false, false, false, false, false, true]);

      // Done once, closed for good; it makes no staff account.
      expect(await setupOpen(pool)).toBe(false);
      expect(await runSetup(input({ name: "someone else" }), pool)).toBe(false);
      expect((await getBusinessProfile(pool))?.name).toBe("סטודיו בדיקה");
      const { rows: staff } = await pool.query("select 1 from staff");
      expect(staff).toHaveLength(0);
    });
  });

  it("stays open when the site's creator has already made the owner account", async () => {
    await withMigratedSchema(async (pool) => {
      await pool.query("insert into staff (email, password_hash, totp_secret) values ('owner@example.test', 'x', 'x')");
      expect(await setupOpen(pool)).toBe(true);
      expect(await runSetup(input(), pool)).toBe(true);
      expect(await setupOpen(pool)).toBe(false);
    });
  });

  it("renames the business in the message templates", async () => {
    await withMigratedSchema(async (pool) => {
      const old = (await getBusinessProfile(pool))!.name;
      await pool.query("update message_templates set body_he = $1 where key = 'confirmation'", [`שלום מ${old}`]);
      await runSetup(input({ type: "general" }), pool);
      const { rows } = await pool.query<{ body: string }>("select body_he as body from message_templates where key = 'confirmation'");
      expect(rows.every((row) => row.body === "שלום מסטודיו בדיקה")).toBe(true);
    });
  });
});
