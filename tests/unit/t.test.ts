import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import enFile from "../../languages/en/messages.json";
import { formatDuration, formatPrice } from "@/i18n/format";
import heFile from "../../languages/he/messages.json";
import { flatten } from "@/i18n/flatten";
import { pick } from "@/i18n/content";
import { isLocalizedPath, localePath, splitLocale } from "@/i18n/locales";
import { isolate } from "@/i18n/t";
import { translator } from "@/i18n/translator";
import { DEFAULT_LOCALE, type Locale, LOCALES } from "@/i18n/locales";

const en = flatten(enFile);
const he = flatten(heFile);

// Every value a string takes, plural ones included: "{when}", "{hours, plural, …}".
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();

const LANGUAGES = path.resolve(import.meta.dirname, "../../languages");
/** Every language pack in the kit, whether or not this client uses it. */
const packs = readdirSync(LANGUAGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({
    code: entry.name,
    strings: flatten(JSON.parse(readFileSync(path.join(LANGUAGES, entry.name, "messages.json"), "utf8")) as Record<string, string>),
  }));

// English as a language of this client, when it has it; these checks are skipped otherwise.
const EN = "en" as Locale;
const HAS_EN = (LOCALES as readonly string[]).includes(EN);
// Hebrew, likewise: its exact wording is checked only when this client has it.
const HE = "he" as Locale;
const HAS_HE = (LOCALES as readonly string[]).includes(HE);

describe("translator()", () => {
  it("fills placeholders and isolates left-to-right values", () => {
    expect(translator(DEFAULT_LOCALE)("site.callUs", { phone: "050-1234567" })).toContain("⁨050-1234567⁩");
    if (HAS_HE) expect(translator(HE)("site.callUs", { phone: "050-1234567" })).toBe("לשאלות אפשר להתקשר: ⁨050-1234567⁩");
    if (HAS_EN) expect(translator(EN)("site.callUs", { phone: "050-1234567" })).toContain("⁨050-1234567⁩");
  });

  it("leaves unknown placeholders visible", () => {
    expect(translator(DEFAULT_LOCALE)("site.callUs")).toContain("{phone}");
  });

  it("isolates numbers", () => {
    expect(isolate(39.9)).toBe("⁨39.9⁩");
  });
});

describe("the language packs", () => {
  for (const { code, strings } of packs) {
    it(`${code} has the same keys as Hebrew and the same placeholders in each string`, () => {
      expect(Object.keys(strings).sort()).toEqual(Object.keys(he).sort());
      for (const [key, text] of Object.entries(he)) expect(placeholders(strings[key] ?? ""), key).toEqual(placeholders(text));
    });
  }

  it("has no Hebrew letters left in English strings", () => {
    expect(Object.entries(en).filter(([, text]) => /[א-ת]/.test(text))).toEqual([]);
  });
});

// The other language: the addresses tests need one that is not the default (English, or Hebrew when English is the default).
const OTHER = (LOCALES.find((locale) => locale !== DEFAULT_LOCALE) ?? EN) as Locale;
const HAS_OTHER = OTHER !== DEFAULT_LOCALE;

describe.skipIf(!HAS_OTHER)("language addresses", () => {
  it(`adds /${OTHER} to public pages and leaves the default language at the plain address`, () => {
    expect(localePath(OTHER, "/")).toBe(`/${OTHER}`);
    expect(localePath(OTHER, "/book?step=pets")).toBe(`/${OTHER}/book?step=pets`);
    expect(localePath(OTHER, "/?source=app")).toBe(`/${OTHER}?source=app`);
    expect(localePath(DEFAULT_LOCALE, `/${OTHER}/services`)).toBe("/services");
    expect(localePath(OTHER, `/${OTHER}/services`)).toBe(`/${OTHER}/services`);
  });

  it("never prefixes the owner area, APIs, redirects or files", () => {
    for (const path of ["/admin", "/admin/inbox", "/api/booking/hold", "/go/book", "/healthz", "/sw.js", "//evil.example"]) {
      expect(localePath(OTHER, path)).toBe(path);
    }
  });

  it("treats only public pages as carrying a language, so APIs never reset the choice", () => {
    expect(isLocalizedPath("/")).toBe(true);
    expect(isLocalizedPath(`/${OTHER}/book`)).toBe(true);
    for (const path of ["/api/booking/hold", "/lang/en", "/go/book", "/admin", "/manifest.webmanifest"]) {
      expect(isLocalizedPath(path), path).toBe(false);
    }
  });

  it("splits the language from the path", () => {
    expect(splitLocale(`/${OTHER}`)).toEqual({ locale: OTHER, path: "/" });
    expect(splitLocale(`/${OTHER}/b/abc`)).toEqual({ locale: OTHER, path: "/b/abc" });
    expect(splitLocale(`/${OTHER}?x=1`)).toEqual({ locale: OTHER, path: "/?x=1" });
    expect(splitLocale(`/${OTHER}glish`)).toEqual({ locale: DEFAULT_LOCALE, path: `/${OTHER}glish` });
    expect(splitLocale("/services")).toEqual({ locale: DEFAULT_LOCALE, path: "/services" });
  });
});

describe.skipIf(!HAS_OTHER)("owner content in another language", () => {
  it("falls back to the default language when a translation is empty", () => {
    const row = (name: string | undefined) => ({ name: "תספורת", translations: name === undefined ? {} : { [OTHER]: { name } } });
    expect(pick(OTHER, row("Haircut"), "name")).toBe("Haircut");
    expect(pick(OTHER, row(undefined), "name")).toBe("תספורת");
    expect(pick(OTHER, row("  "), "name")).toBe("תספורת");
    expect(pick(DEFAULT_LOCALE, row("Haircut"), "name")).toBe("תספורת");
  });
});

describe.skipIf(!HAS_EN)("formats in English", () => {
  it("formats prices and durations", () => {
    expect(formatPrice(22000, EN)).toMatch(/₪\s?220/);
    expect(formatDuration(50, EN)).toBe("50 min");
    expect(formatDuration(80, EN)).toBe("1 h 20 min");
  });
});
