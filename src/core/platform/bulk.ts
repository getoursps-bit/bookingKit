// R2.2–R2.3: the one pattern for acting on many items at once. A list puts a
// check box named `pick.<id>` on each row (the `BulkForm` view part does
// this), and the route reads the ticked ids here; a single item can send
// `ids` instead ("12" or "12,13"). The route then checks each id, runs them
// all in one transaction and writes one audit row per item.

/** The most items one bulk action takes; a page of a list is never longer. */
export const BULK_MAX = 200;

/** The ids ticked on the form (`pick.<id>`) or listed in `ids`, without repeats, at most `BULK_MAX`. */
export function pickedIds(form: Record<string, string | undefined>, max: number = BULK_MAX): number[] {
  const ids = new Set<number>();
  for (const [key, value] of Object.entries(form)) {
    const match = /^pick\.(\d{1,15})$/.exec(key);
    if (match && value) ids.add(Number(match[1]));
  }
  for (const part of (form.ids ?? "").split(",")) {
    if (/^\d{1,15}$/.test(part.trim())) ids.add(Number(part.trim()));
  }
  return [...ids].filter((id) => id > 0).slice(0, max);
}
