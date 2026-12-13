// Generated from client.json by `pnpm brand`. Do not edit: change client.json and run it again.
import { enGB as enDates, he as heDates } from "date-fns/locale";
import enContent from "../../languages/en/content.json" with { type: "json" };
import heContent from "../../languages/he/content.json" with { type: "json" };
import enMessages from "../../languages/en/messages.json" with { type: "json" };
import heMessages from "../../languages/he/messages.json" with { type: "json" };
import type { Locale } from "./languages.generated";

export const MESSAGES = { en: enMessages, he: heMessages };
/** The starting content (services, products, message wording) in each language. */
export const CONTENT: Record<Locale, typeof enContent> = { en: enContent, he: heContent };
export const DATE_LOCALES: Record<Locale, typeof enDates> = { en: enDates, he: heDates };
