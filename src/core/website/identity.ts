import { cache } from "react";
import { brand, brandName, theme } from "@/brand";
import type { BrandMark } from "@/brand.schema";
import { pick } from "@/i18n/content";
import type { Locale } from "@/i18n/locales";
import { getSettings } from "../platform/settings";
import { COLOUR_PRESETS, type ColourSet } from "./colours";
import { getBusinessProfile } from "./content";

// Who the site is: its name, mark and brand colour. The owner sets them on the
// setup page (D11), so they live in the database; client.json gives the
// values a site starts with and the ones used when the database has none.

export type Identity = {
  /** The business name in a language. */
  name: (locale: Locale) => string;
  mark: BrandMark;
  colours: ColourSet;
  /** True when the colours are the owner's pick rather than client.json's. */
  picked: boolean;
};

const FROM_CLIENT: ColourSet = {
  brand: theme.colors.brand,
  strong: theme.colors["brand-strong"],
  deep: theme.colors["brand-deep"],
  soft: theme.colors["brand-soft"],
};

/** The site's identity, read once per request. Falls back to client.json when the database cannot be read. */
export const getIdentity = cache(async (): Promise<Identity> => {
  try {
    const [profile, settings] = await Promise.all([getBusinessProfile(), getSettings()]);
    const colour = settings["brand.colour"];
    return {
      name: (locale) => (profile ? pick(locale, profile, "name") : brandName(locale)),
      mark: settings["brand.mark"] ?? brand.mark,
      colours: colour ? COLOUR_PRESETS[colour] : FROM_CLIENT,
      picked: colour !== null,
    };
  } catch {
    return { name: brandName, mark: brand.mark, colours: FROM_CLIENT, picked: false };
  }
});

/** The CSS that lays the owner's colours over client.json's; empty when she picked none. */
export function identityStyle(identity: Identity): string {
  if (!identity.picked) return "";
  const { brand: main, strong, deep, soft } = identity.colours;
  return `html:root{--color-brand:${main};--color-brand-strong:${strong};--color-brand-deep:${deep};--color-brand-soft:${soft}}`;
}
