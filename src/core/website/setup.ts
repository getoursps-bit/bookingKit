import { z } from "zod";
import { BRAND_MARKS } from "@/brand.schema";
import { DEFAULT_LOCALE, LOCALES, setMainLocale } from "@/i18n/locales";
import type { Translations } from "@/i18n/content";
import { MESSAGES } from "@/i18n/packs.generated";
import { BUSINESS_TYPES, type BusinessType, typeSeed } from "../../../db/seed/structure";
import { listServices, setOpeningHours, upsertService } from "../booking/catalog";
import { getPool, query, withTransaction } from "../platform/db";
import { log } from "../platform/log";
import { markSetupDone, setupOpen } from "../platform/setup";
import { updateSetting } from "../platform/settings";
import { COLOUR_KEYS } from "./colours";
import { getBusinessProfile, updateBusinessProfile } from "./content";

// The first-run setup (D11): one form sets the business's name, its main
// language (D16), its starting services and hours, its colour and mark.
// The owner account is made by whoever creates the site (T30), and phone,
// city and address are filled in later in the owner area, where everything
// stays editable.

/** The business types the setup page offers; "other" starts with the general services. */
export const SETUP_TYPES = [...BUSINESS_TYPES.filter((type) => type !== "general"), "general"] as const;

export const SetupInput = z.object({
  name: z.string().trim().min(1).max(80),
  /** The main language, with the plain addresses; one of the site's languages. */
  language: z.enum(LOCALES),
  type: z.enum(BUSINESS_TYPES as [BusinessType, ...BusinessType[]]),
  colour: z.enum(COLOUR_KEYS),
  mark: z.enum(BRAND_MARKS),
});
export type SetupInput = z.output<typeof SetupInput>;

type TypeTexts = { services?: Record<string, { name: string; includes?: string }> };

/** A business type's service text in one language, from its language pack. */
function typeTexts(locale: string, type: BusinessType): NonNullable<TypeTexts["services"]> {
  const pack = (MESSAGES as Record<string, { types?: Record<string, TypeTexts> }>)[locale];
  return pack?.types?.[type]?.services ?? {};
}

/**
 * Runs the setup in one transaction and closes it. False when setup was
 * already done.
 */
export async function runSetup(input: SetupInput, db = getPool()): Promise<boolean> {
  const result = await withTransaction(async (client) => {
    // Checked again inside the transaction, so two forms sent at once cannot both run.
    await query("lock table settings in share row exclusive mode", [], client);
    if (!(await setupOpen(client))) return false;

    const before = await getBusinessProfile(client);
    const oldName = before?.name ?? null;
    await updateBusinessProfile(
      {
        name: input.name,
        tagline: before?.tagline ?? null,
        city: before?.city ?? null,
        address: before?.address ?? null,
        phoneE164: before?.phoneE164 ?? null,
        social: before?.social ?? {},
        logoKey: before?.logoKey ?? null,
        coverKey: before?.coverKey ?? null,
        // One name in every language until the owner writes another.
        translations: {},
      },
      { staffId: null, db: client },
    );
    await updateSetting("brand.colour", input.colour, null, client);
    await updateSetting("brand.mark", input.mark, null, client);
    await updateSetting("site.language", input.language, null, client);

    // The type's services replace the starting ones. Old ones are switched off, not deleted,
    // so nothing that points at them breaks; one with the same name is reused.
    const seed = typeSeed(input.type);
    const existing = await listServices({}, client);
    await query("update services set active = false", [], client);
    const main = typeTexts(DEFAULT_LOCALE, input.type);
    for (const [index, service] of seed.services.entries()) {
      const text = main[service.key];
      if (!text) continue;
      const translations: Translations = {};
      for (const locale of LOCALES) {
        if (locale === DEFAULT_LOCALE) continue;
        const other = typeTexts(locale, input.type)[service.key];
        if (other) translations[locale] = { name: other.name, ...(other.includes ? { includes: other.includes } : {}) };
      }
      await upsertService(
        {
          id: existing.find((row) => row.name === text.name)?.id,
          name: text.name,
          includes: text.includes ?? null,
          durationMin: service.duration_min,
          priceFromAgorot: service.price_from_agorot,
          bookableOnline: service.bookable_online,
          active: true,
          sortOrder: index,
          translations,
        },
        { staffId: null, db: client },
      );
    }
    for (const day of seed.opening_hours) {
      await setOpeningHours(
        { weekday: day.weekday, opens: day.opens, closes: day.closes, closed: day.closed },
        { staffId: null, db: client },
      );
    }

    // The message templates were seeded with the starting name.
    if (oldName && oldName !== input.name) {
      await query(
        `update message_templates set body_he = replace(body_he, $1, $2), subject_he = replace(subject_he, $1, $2)`,
        [oldName, input.name],
        client,
      );
      await query(
        `update content_translations set value = replace(value, $1, $2) where entity = 'message_template'`,
        [oldName, input.name],
        client,
      );
    }

    await markSetupDone(client);
    return true;
  }, db);
  if (result) {
    // This process's addresses follow at once; others reload it within a minute.
    setMainLocale(input.language);
    log.info({ type: input.type, language: input.language }, "setup done");
  }
  return result;
}
