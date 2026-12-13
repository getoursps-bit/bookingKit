import { type Locale, mainLocale, setMainLocale } from "../../i18n/locales";
import { type Db, query } from "./db";

// The main language (setting site.language, D16) is needed by code that cannot
// wait for the database, such as building an address. So each process keeps it
// in memory (mainLocale()) and reloads it from here: the web server at start
// and at most once a minute after, the worker every minute. A failed read keeps
// the value it had.

const REFRESH_MS = 60_000;
let loadedAt = 0;

/** Reads the main language into this process, unless it was read less than `maxAgeMs` ago. */
export async function loadMainLocale(maxAgeMs = 0, db?: Db): Promise<void> {
  if (Date.now() - loadedAt < maxAgeMs) return;
  loadedAt = Date.now();
  try {
    const [row] = await query<{ value: unknown }>("select value from settings where key = 'site.language'", [], db);
    setMainLocale(row?.value ?? null);
  } catch {
    // No database yet (a build, a fresh container): keep the language we have.
  }
}

/** The main language, read again if the copy in memory is older than a minute. */
export async function currentMainLocale(): Promise<Locale> {
  await loadMainLocale(REFRESH_MS);
  return mainLocale();
}
