import { DEFAULT_LOCALE, type Locale, LOCALES, PACKS } from "./languages.generated";

// The site's languages come from client.json (see languages.generated.ts).
// The main language keeps the plain addresses; each other language lives
// under /<code>. The owner area has no prefix and follows the language cookie.
//
// Two different "first" languages:
// - DEFAULT_LOCALE (client.json) is the language of the database's plain
//   columns; every other language is a translation. It never changes at run time.
// - mainLocale() is the language with the plain addresses and the one a
//   visitor gets when nothing else says. The owner picks it on the setup page
//   (setting site.language, D16); until then it is DEFAULT_LOCALE.

export { DEFAULT_LOCALE, type Locale, LOCALES, PACKS };

// On globalThis, so the proxy, the pages and the browser bundle share one value.
const MAIN = Symbol.for("bookingkit.mainLocale");
type Holder = { [MAIN]?: Locale };

/** The language with the plain addresses (see above). */
export function mainLocale(): Locale {
  return (globalThis as Holder)[MAIN] ?? DEFAULT_LOCALE;
}

/** Sets the main language for this process or page; anything that is not one of the site's languages means DEFAULT_LOCALE. */
export function setMainLocale(locale: unknown): void {
  (globalThis as Holder)[MAIN] = isLocale(locale) ? locale : DEFAULT_LOCALE;
}

/** Every language but the one given. Typed loosely on purpose: with one language the list is empty, not impossible. */
export function othersThan(locale: Locale): Locale[] {
  return (LOCALES as readonly Locale[]).filter((other) => other !== locale);
}

/** The languages kept as translations in the database: every one but DEFAULT_LOCALE. */
export const OTHER_LOCALES: readonly Locale[] = othersThan(DEFAULT_LOCALE);

/** Remembers the last language a visitor chose, for form posts and the owner area. */
export const LOCALE_COOKIE = "bk_locale";
/** Set by the proxy on every page request; read through getLocale(). */
export const LOCALE_HEADER = "x-bk-locale";

export function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : mainLocale();
}

export function dirOf(locale: Locale): "rtl" | "ltr" {
  return PACKS[locale].dir;
}

/** Paths that never get a language prefix: the owner area, APIs, redirects and files. */
function unprefixed(path: string): boolean {
  return /^\/(admin|api|go|lang|healthz|app-icon|_next)(\/|$)|^\/[^/]+\.\w+$/.test(path);
}

/** True for public pages, whose address carries the language; false for everything in unprefixed(). */
export function isLocalizedPath(pathname: string): boolean {
  return !unprefixed(pathname);
}

/** The address of a public page in a language: "/book" → "/en/book" in English. */
export function localePath(locale: Locale, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || unprefixed(path)) return path;
  const { path: bare } = splitLocale(path);
  if (locale === mainLocale()) return bare;
  const prefix = `/${locale}`;
  return bare === "/" ? prefix : bare.startsWith("/?") || bare.startsWith("/#") ? `${prefix}${bare.slice(1)}` : `${prefix}${bare}`;
}

const prefixes = new Map<Locale, RegExp | null>();

/** The address prefixes for a main language: one per other language. */
function prefixOf(main: Locale): RegExp | null {
  if (!prefixes.has(main)) {
    const others = othersThan(main);
    prefixes.set(main, others.length ? new RegExp(`^/(${others.join("|")})(?=$|[/?#])`) : null);
  }
  return prefixes.get(main)!;
}

/** Splits "/en/book?x=1" into its language and the plain path "/book?x=1". */
export function splitLocale(path: string): { locale: Locale; path: string } {
  const main = mainLocale();
  const match = prefixOf(main)?.exec(path);
  if (!match) return { locale: main, path };
  const rest = path.slice(match[0].length);
  return { locale: match[1] as Locale, path: rest === "" ? "/" : rest.startsWith("/") ? rest : `/${rest}` };
}
