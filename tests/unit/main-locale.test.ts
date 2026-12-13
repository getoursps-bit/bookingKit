import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, LOCALES, localePath, mainLocale, setMainLocale, splitLocale, toLocale } from "@/i18n/locales";

// The main language (D16): the one with the plain addresses, picked on the
// setup page. The database's plain columns stay in DEFAULT_LOCALE.

const other = LOCALES.find((code) => code !== DEFAULT_LOCALE);

afterEach(() => setMainLocale(null));

describe("the main language", () => {
  it("is client.json's default until one is set, and ignores anything that is not a site language", () => {
    expect(mainLocale()).toBe(DEFAULT_LOCALE);
    setMainLocale("xx");
    expect(mainLocale()).toBe(DEFAULT_LOCALE);
  });

  it.skipIf(!other)("moves the plain addresses to the language picked", () => {
    setMainLocale(other);
    expect(localePath(other!, "/book?x=1")).toBe("/book?x=1");
    expect(localePath(DEFAULT_LOCALE, "/book?x=1")).toBe(`/${DEFAULT_LOCALE}/book?x=1`);
    expect(localePath(DEFAULT_LOCALE, "/")).toBe(`/${DEFAULT_LOCALE}`);
    expect(splitLocale("/book")).toEqual({ locale: other, path: "/book" });
    expect(splitLocale(`/${DEFAULT_LOCALE}/book`)).toEqual({ locale: DEFAULT_LOCALE, path: "/book" });
    // The main language has no prefix of its own.
    expect(splitLocale(`/${other}/book`)).toEqual({ locale: other, path: `/${other}/book` });
    expect(toLocale(undefined)).toBe(other);
  });
});
