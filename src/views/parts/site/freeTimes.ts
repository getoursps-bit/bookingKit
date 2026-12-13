import { firstWith } from "@/extension/registry";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/locales";
import { isolate, type Translate } from "@/i18n/t";
import { getWeek } from "@/core/booking/service";
import { hourRanges } from "@/core/booking/hours";
import { addLocalDays, weekdayOf } from "@/core/booking/slots";
import { listServices, type OpeningHours } from "@/core/booking/catalog";
import { formatLocal, localDateOf } from "@/core/platform/time";

// The next free times and the open / closed line, shared by the home page's layouts.

/** The closest free time and the four after it. */
export const SLOTS_SHOWN = 5;

export type FreeTimes = { date: string; slots: Date[] };

/** Today's free start times, or the first day that has any. Null when nothing is free or the lookup fails. */
export async function freeTimes(today: string): Promise<FreeTimes | null> {
  try {
    // The free times are worked out for one service: the one an extension names, else the first that books online.
    const services = await listServices({ activeOnly: true });
    const named = firstWith("previewService");
    const preview = named ? await named(services) : (services.find((service) => service.bookableOnline) ?? null);
    if (!preview) return null;
    const serviceIds = [preview.id];
    const result = await getWeek({ date: today, serviceIds });
    if (!result.ok) return null;
    if (result.week.slots.length > 0) return { date: today, slots: result.week.slots.slice(0, SLOTS_SHOWN) };
    const first = result.week.firstAvailable;
    if (!first) return null;
    const next = await getWeek({ date: first.date, serviceIds });
    const slots = next.ok && next.week.slots.length > 0 ? next.week.slots : [first.start];
    return { date: first.date, slots: slots.slice(0, SLOTS_SHOWN) };
  } catch {
    // The free times are a nice-to-have; the page still renders without them.
    return null;
  }
}

/** "Open today until 19:00", "Opens today at 09:00" or "Closed today". */
export function openStatus(t: Translate, hours: OpeningHours[], now: Date): { open: boolean; text: string } {
  const ranges = hourRanges(hours.find((row) => row.weekday === weekdayOf(localDateOf(now))));
  const time = formatLocal(now, "HH:mm", DEFAULT_LOCALE);
  // In a break between two ranges the next opening is what matters.
  for (const range of ranges) {
    if (time < range.opens) return { open: false, text: t("home.opensToday", { time: isolate(range.opens) }) };
    if (time < range.closes) return { open: true, text: t("home.openUntil", { time: isolate(range.closes) }) };
  }
  return { open: false, text: t("home.closedToday") };
}

/** "Free today", "Free tomorrow" or "Free Wednesday 12/11". */
export function freeTitle(t: Translate, locale: Locale, free: FreeTimes, today: string): string {
  const first = free.slots[0];
  if (!first || free.date === today) return t("home.freeToday");
  if (free.date === addLocalDays(today, 1)) return t("home.freeTomorrow");
  return t("home.freeOn", { day: isolate(formatLocal(first, "EEEE d/M", locale)) });
}

/** The closest free time as a line of text: "First available: today 15:30". */
export function closestText(t: Translate, locale: Locale, free: FreeTimes, first: Date, today: string): string {
  const time = formatLocal(first, "HH:mm", locale);
  const when =
    free.date === today
      ? t("home.todayAt", { time })
      : free.date === addLocalDays(today, 1)
        ? t("home.tomorrowAt", { time })
        : formatLocal(first, "EEE d/M HH:mm", locale);
  return t("home.firstFree", { when });
}
