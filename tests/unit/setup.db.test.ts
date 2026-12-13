import { generate } from "otplib";
import { afterEach, describe, expect, it } from "vitest";
import { testDbAvailable, withMigratedSchema } from "../setup/db";
import { resetConfigForTests } from "@/core/platform/config";
import { setupCode, setupCodeOk, setupOpen } from "@/core/platform/setup";
import { getSettings } from "@/core/platform/settings";
import { acceptInvite, openInvite } from "@/core/platform/staff/team";
import { listServices } from "@/core/booking/catalog";
import { getBusinessProfile } from "@/core/website/content";
import { runSetup, SetupInput } from "@/core/website/setup";
import { LOCALES, mainLocale, setMainLocale } from "@/i18n/locales";

// The first-run setup page (D11, D12, D16): the code, what one form sets, and that it closes once there is an owner.

const hasDb = await testDbAvailable();
const PASSWORD = "a long enough password";
// The last of the site's languages, so a site with two picks the one that is not client.json's default.
const LANGUAGE = LOCALES.at(-1)!;

const input = (overrides: Record<string, string> = {}) =>
  SetupInput.parse({
    name: "סטודיו בדיקה",
    phone: "050-000-0000",
    city: "חיפה",
    address: "",
    language: LANGUAGE,
    type: "hair",
    colour: "violet",
    mark: "chat",
    email: "Owner@Example.test",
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
  it("turns a local phone into E.164 and refuses a bad phone or email", () => {
    expect(input().phone).toBe("+972500000000");
    expect(input({ phone: "" }).phone).toBeNull();
    expect(SetupInput.safeParse({ ...input(), phone: "12" }).success).toBe(false);
    expect(SetupInput.safeParse({ ...input(), email: "not an email" }).success).toBe(false);
    expect(SetupInput.safeParse({ ...input(), language: "xx" }).success).toBe(false);
  });
});

describe.skipIf(!hasDb)("running the setup", () => {
  it("sets the business, its main language, its type's services and hours, colour and mark, and opens the owner's invitation", async () => {
    await withMigratedSchema(async (pool) => {
      expect(await setupOpen(pool)).toBe(true);
      const done = await runSetup(input(), pool);
      expect(done?.invite).toMatch(/^\/admin\/invite\/[\w-]{20,}$/);

      const profile = await getBusinessProfile(pool);
      expect([profile?.name, profile?.city, profile?.phoneE164]).toEqual(["סטודיו בדיקה", "חיפה", "+972500000000"]);
      const settings = await getSettings(pool);
      expect([settings["brand.colour"], settings["brand.mark"], settings["site.language"]]).toEqual(["violet", "chat", LANGUAGE]);
      expect(mainLocale()).toBe(LANGUAGE);
      const active = await listServices({ activeOnly: true }, pool);
      expect(active.map((service) => service.durationMin)).toEqual([60, 30, 120, 45]);
      const { rows: hours } = await pool.query<{ closed: boolean }>("select closed from opening_hours order by weekday");
      expect(hours.map((day) => day.closed)).toEqual([false, false, false, false, false, false, true]);

      // Still open until the owner accepts; the invitation then makes the account and setup closes.
      expect(await setupOpen(pool)).toBe(true);
      const token = done!.invite.split("/").at(-1)!;
      const opened = await openInvite(token, pool);
      expect([opened?.email, opened?.role]).toEqual(["owner@example.test", "owner"]);
      const accepted = await acceptInvite(token, { password: PASSWORD, code: await generate({ secret: opened!.key }) }, pool);
      expect(accepted.ok).toBe(true);
      expect(await setupOpen(pool)).toBe(false);
      expect(await runSetup(input({ name: "someone else" }), pool)).toBeNull();
      expect((await getBusinessProfile(pool))?.name).toBe("סטודיו בדיקה");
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
