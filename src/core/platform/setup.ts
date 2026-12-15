import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "./config";
import { type Db, query } from "./db";

// The first-run setup page (D11, D12) is open only until setup has been done
// (the 'setup.done' row in settings, T30; the owner account is made by the
// site's creator, not here), and only to someone with the setup code: SETUP_TOKEN when it is
// set, otherwise a code worked out from SESSION_SECRET, so every instance of
// the site agrees on it without storing anything. The server prints it in its
// log at start while setup is open.

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** The setup code, as XXXX-XXXX unless SETUP_TOKEN gives another. */
export function setupCode(): string {
  const fixed = process.env.SETUP_TOKEN?.trim();
  if (fixed) return fixed;
  const bytes = createHmac("sha256", getConfig().SESSION_SECRET).update("bookingkit:setup").digest();
  const chars = [...bytes.subarray(0, 8)].map((byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

const normal = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** True when `typed` is the setup code; spaces, dashes and letter case do not matter. */
export function setupCodeOk(typed: string): boolean {
  const left = Buffer.from(normal(typed));
  const right = Buffer.from(normal(setupCode()));
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

// Kept out of the settings schema on purpose, so the owner's settings form can never reopen setup.
const SETUP_DONE = "setup.done";

/** True while setup may run: it has not been done yet. */
export async function setupOpen(db?: Db): Promise<boolean> {
  const [row] = await query<{ done: boolean }>("select exists (select 1 from settings where key = $1) as done", [SETUP_DONE], db);
  return !row?.done;
}

/** Closes setup for good. */
export async function markSetupDone(db?: Db): Promise<void> {
  await query("insert into settings (key, value) values ($1, 'true'::jsonb) on conflict (key) do nothing", [SETUP_DONE], db);
}
