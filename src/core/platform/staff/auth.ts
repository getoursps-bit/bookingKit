import { randomInt, timingSafeEqual } from "node:crypto";
import argon2 from "argon2";
import { generateSecret, generateURI, verify as verifyTotp } from "otplib";
import { DEFAULT_LOCALE, type Locale } from "../../../i18n/locales";
import { type Db, getPool, query, withTransaction } from "../db";
import { writeAudit } from "../audit";
import { newRawToken, secretHash } from "../identity/hash";
import { Notify } from "../notify";
import { claimOne } from "../outbox";
import { hit } from "../rateLimits";
import type { Role } from "./permissions";

// Staff login, two ways to the same 30-day session cookie (it renews on use,
// so the home-screen app stays in):
// - email and password (Argon2id), then a time-based code from an app, or
//   (D17) a code sent by email or WhatsApp when the person asks for one;
// - or a 6-digit code sent to the staff email.
// A forgotten password is replaced with another emailed code (`resetPassword`).

export { SESSION_COOKIE, SESSION_DAYS } from "./cookie";
import { SESSION_DAYS } from "./cookie";
import { brandName } from "@/brand";
export const PENDING_COOKIE = "bk_admin_2fa";
/** The address an emailed login code was sent to, signed, while the code is live. */
export const EMAIL_PENDING_COOKIE = "bk_admin_mail";
/** The address a password reset code was sent to, signed, while the code is live. */
export const RESET_PENDING_COOKIE = "bk_admin_reset";
const LOCK = { windowMin: 15, maxFailures: 10 };

export type Staff = { id: number; email: string; role: Role };

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export type PasswordResult = { ok: true; staffId: number } | { ok: false; reason: "Wrong" | "Locked" };

/**
 * Checks email and password. Ten failures for one email in 15 minutes lock it
 * for 15 minutes. The answer never says whether the email exists.
 */
export async function checkPassword(email: string, password: string, db: Db = getPool()): Promise<PasswordResult> {
  const address = email.trim().toLowerCase();
  const [staff] = await query<{ id: number; passwordHash: string; locked: boolean }>(
    `select id::int, password_hash as "passwordHash", coalesce(locked_until > now(), false) as locked
     from staff where lower(email) = $1`,
    [address],
    db,
  );
  if (staff?.locked) return { ok: false, reason: "Locked" };
  const valid = staff ? await argon2.verify(staff.passwordHash, password).catch(() => false) : false;
  if (valid && staff) {
    await query("update staff set failed_logins = 0 where id = $1", [staff.id], db);
    return { ok: true, staffId: staff.id };
  }
  const allowed = await hit(`login:${address}`, LOCK.windowMin, LOCK.maxFailures, db);
  if (staff) {
    await query(
      `update staff set failed_logins = failed_logins + 1,
         locked_until = case when $2 then now() + make_interval(mins => $3::int) else locked_until end
       where id = $1`,
      [staff.id, !allowed, LOCK.windowMin],
      db,
    );
  }
  return { ok: false, reason: allowed ? "Wrong" : "Locked" };
}

/** Checks the 6-digit app code; each time step can be used once. */
export async function checkTotp(staffId: number, code: string, db: Db = getPool()): Promise<boolean> {
  const [staff] = await query<{ secret: string | null; lastStep: string | null }>(
    `select totp_secret as secret, totp_last_step::text as "lastStep" from staff where id = $1`,
    [staffId],
    db,
  );
  if (!staff?.secret || !/^\d{6}$/.test(code)) return false;
  const result = await verifyTotp({ secret: staff.secret, token: code, epochTolerance: 30 }).catch(() => null);
  if (!result?.valid) return false;
  const step = Math.floor(Date.now() / 30_000) + (result.delta ?? 0);
  const used = await query(
    `update staff set totp_last_step = $2 where id = $1 and (totp_last_step is null or totp_last_step < $2) returning id`,
    [staffId, step],
    db,
  );
  return used.length > 0;
}

export const EMAIL_CODE_TTL_MIN = 10;
export const RESET_CODE_TTL_MIN = 10;
/** The shortest password a staff member may choose, here and in `pnpm staff:create`. */
export const MIN_PASSWORD_LENGTH = 12;
const EMAIL_CODE_TRIES = 5;
const EMAIL_CODE_SENDS = { windowMin: 15, max: 3 };

export type EmailCodeSend = { ok: true } | { ok: false; reason: "Locked" | "EmailFailed" };

// The two codes sent to the staff email: one logs in, one sets a new
// password. Each has its own columns, so asking for one never cancels the other.
const CODES = {
  login: { kind: "staff_code", column: "email_code", limitKey: "login:email-code", ttlMin: EMAIL_CODE_TTL_MIN },
  reset: { kind: "staff_reset", column: "reset_code", limitKey: "login:reset-code", ttlMin: RESET_CODE_TTL_MIN },
} as const;
type CodePurpose = keyof typeof CODES;

function codeHash(purpose: CodePurpose, staffId: number, code: string): string {
  return secretHash(purpose === "login" ? `staff:${staffId}:${code}` : `staff:${staffId}:${purpose}:${code}`);
}

/**
 * Emails a code to a staff account. The answer is the same whether or not the
 * address has an account, so the page never tells which emails exist. Three
 * sends per address and purpose in 15 minutes; each new code replaces the
 * last. The code goes through an outbox row and `route()` like every message.
 */
async function sendStaffCode(purpose: CodePurpose, email: string, locale: Locale, db: Db): Promise<EmailCodeSend> {
  const { limitKey } = CODES[purpose];
  const address = email.trim().toLowerCase();
  if (!(await hit(`${limitKey}:${address}`, EMAIL_CODE_SENDS.windowMin, EMAIL_CODE_SENDS.max, db))) {
    return { ok: false, reason: "Locked" };
  }
  const [staff] = await query<{ id: number; email: string; locked: boolean }>(
    `select id::int, email, coalesce(locked_until > now(), false) as locked from staff where lower(email) = $1`,
    [address],
    db,
  );
  if (!staff) return { ok: true };
  if (staff.locked) return { ok: false, reason: "Locked" };
  return (await issueStaffCode(purpose, { ...staff, phone: null }, "email", locale, db))
    ? { ok: true }
    : { ok: false, reason: "EmailFailed" };
}

/**
 * Makes a new code for an account (replacing the last one of that purpose)
 * and sends it at once on the channel asked for. False when it could not be
 * sent; the code is then dropped.
 */
async function issueStaffCode(
  purpose: CodePurpose,
  staff: { id: number; email: string; phone: string | null },
  prefer: SecondChannel,
  locale: Locale,
  db: Db,
): Promise<boolean> {
  const { kind, column, ttlMin } = CODES[purpose];
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await query(
    `update staff set ${column}_hash = $2, ${column}_attempts = 0,
       ${column}_expires_at = now() + make_interval(mins => $3::int)
     where id = $1`,
    [staff.id, codeHash(purpose, staff.id, code), ttlMin],
    db,
  );
  const [id] = await Notify.queue([{ kind, templateKey: kind, staffId: staff.id }], db);
  const row = id ? await claimOne(id, db) : null;
  const sent = row ? await Notify.send(row, { phone: staff.phone, email: staff.email, prefer, locale }, { code }, { db }) : null;
  if (!sent?.ok) {
    await query(`update staff set ${column}_hash = null, ${column}_expires_at = null where id = $1`, [staff.id], db);
    return false;
  }
  return true;
}

/**
 * Uses up one try of a live code and says whether it was right: five tries per
 * code, counted in the database before comparing. A locked account is refused.
 * Returns the staff id and the stored hash, so the caller can spend the code.
 */
async function tryStaffCode(
  purpose: CodePurpose,
  who: string | { id: number },
  code: string,
  db: Db,
): Promise<{ id: number; hash: string } | null> {
  const { column } = CODES[purpose];
  if (!/^\d{6}$/.test(code)) return null;
  const [where, key] = typeof who === "string" ? ["lower(email) = $1", who.trim().toLowerCase()] : ["id = $1", who.id];
  const [staff] = await query<{ id: number; hash: string }>(
    `update staff set ${column}_attempts = ${column}_attempts + 1
     where ${where} and ${column}_hash is not null and ${column}_expires_at > now()
       and ${column}_attempts < $2 and not coalesce(locked_until > now(), false)
     returning id::int, ${column}_hash as hash`,
    [key, EMAIL_CODE_TRIES],
    db,
  );
  if (!staff) return null;
  const given = Buffer.from(codeHash(purpose, staff.id, code));
  const stored = Buffer.from(staff.hash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return null;
  return staff;
}

/** Emails a login code to a staff account (see `sendStaffCode`). */
export function sendEmailCode(email: string, locale: Locale, db: Db = getPool()): Promise<EmailCodeSend> {
  return sendStaffCode("login", email, locale, db);
}

/** Checks an emailed login code; a right code is used up. */
export async function checkEmailCode(email: string, code: string, db: Db = getPool()): Promise<number | null> {
  return spendLoginCode(await tryStaffCode("login", email, code, db), db);
}

async function spendLoginCode(staff: { id: number } | null, db: Db): Promise<number | null> {
  if (!staff) return null;
  await query(
    `update staff set email_code_hash = null, email_code_expires_at = null, email_code_attempts = 0, failed_logins = 0
     where id = $1`,
    [staff.id],
    db,
  );
  return staff.id;
}

/** Where a login code can be sent instead of the app (D17). */
export type SecondChannel = "email" | "messaging";
const SECOND_CHANNELS: SecondChannel[] = ["email", "messaging"];

/**
 * The ways this account can get its second-step code besides the app: email
 * when email messages work, WhatsApp when messaging works and the account has
 * a number. The routing table decides, as for every message.
 */
export async function secondStepChannels(staffId: number, db: Db = getPool()): Promise<SecondChannel[]> {
  const [staff] = await query<{ email: string; phone: string | null }>(
    `select email, phone_e164 as phone from staff where id = $1`,
    [staffId],
    db,
  );
  if (!staff) return [];
  const usable: SecondChannel[] = [];
  for (const prefer of SECOND_CHANNELS) {
    const plan = await Notify.plan("staff_code", { ...staff, prefer }, db);
    if (plan.includes(prefer)) usable.push(prefer);
  }
  return usable;
}

/**
 * Sends the second-step code (after the password) by email or WhatsApp. Three
 * sends per account in 15 minutes. The same box on the page takes this code
 * or the app's.
 */
export async function sendSecondCode(
  staffId: number,
  channel: SecondChannel,
  locale: Locale,
  db: Db = getPool(),
): Promise<{ ok: true } | { ok: false; reason: "Locked" | "SendFailed" }> {
  if (!(await secondStepChannels(staffId, db)).includes(channel)) return { ok: false, reason: "SendFailed" };
  if (!(await hit(`login:second-code:${staffId}`, EMAIL_CODE_SENDS.windowMin, EMAIL_CODE_SENDS.max, db))) {
    return { ok: false, reason: "Locked" };
  }
  const [staff] = await query<{ id: number; email: string; phone: string | null; locked: boolean }>(
    `select id::int, email, phone_e164 as phone, coalesce(locked_until > now(), false) as locked from staff where id = $1`,
    [staffId],
    db,
  );
  if (!staff) return { ok: false, reason: "SendFailed" };
  if (staff.locked) return { ok: false, reason: "Locked" };
  return (await issueStaffCode("login", staff, channel, locale, db)) ? { ok: true } : { ok: false, reason: "SendFailed" };
}

/** Checks a second-step code sent by email or WhatsApp; a right code is used up. */
export async function checkSecondCode(staffId: number, code: string, db: Db = getPool()): Promise<boolean> {
  return (await spendLoginCode(await tryStaffCode("login", { id: staffId }, code, db), db)) !== null;
}

/** Sets or clears a staff member's WhatsApp number (E.164), for the login code (D17), with an audit entry. */
export async function setStaffPhone(staffId: number, phoneE164: string | null, byStaffId: number, db: Db = getPool()): Promise<boolean> {
  return withTransaction(async (client) => {
    const rows = await query("update staff set phone_e164 = $2 where id = $1 returning id", [staffId, phoneE164], client);
    if (!rows.length) return false;
    await writeAudit(client, { staffId: byStaffId, actor: "staff", entity: "staff", entityId: staffId, action: "phone" });
    return true;
  }, db);
}

/** Emails a code for setting a new password (see `sendStaffCode`). */
export function sendResetCode(email: string, locale: Locale, db: Db = getPool()): Promise<EmailCodeSend> {
  return sendStaffCode("reset", email, locale, db);
}

export type ResetResult = { ok: true } | { ok: false; reason: "Code" | "Short" };

/**
 * Sets a new password with an emailed reset code. A password that is too short
 * is refused before the code is tried, so it costs no try. A right code is
 * used up, every session of the account ends (the person logs in again, with
 * the app code or an email code as usual), and the change is audited.
 */
export async function resetPassword(
  email: string,
  code: string,
  password: string,
  db: Db = getPool(),
): Promise<ResetResult> {
  if (password.length < MIN_PASSWORD_LENGTH) return { ok: false, reason: "Short" };
  const staff = await tryStaffCode("reset", email, code, db);
  if (!staff) return { ok: false, reason: "Code" };
  const passwordHash = await hashPassword(password);
  const done = await withTransaction(async (client) => {
    // The hash in the where clause makes a code good for one reset, even when
    // two arrive at once.
    const [row] = await query(
      `update staff set password_hash = $3, reset_code_hash = null, reset_code_expires_at = null,
         reset_code_attempts = 0, failed_logins = 0
       where id = $1 and reset_code_hash = $2 returning id`,
      [staff.id, staff.hash, passwordHash],
      client,
    );
    if (!row) return false;
    await query("delete from staff_sessions where staff_id = $1", [staff.id], client);
    await writeAudit(client, { staffId: staff.id, actor: "staff", entity: "staff", entityId: staff.id, action: "password_reset" });
    return true;
  }, db);
  return done ? { ok: true } : { ok: false, reason: "Code" };
}

/** The business name the owner set (it names the account in the authenticator app); client.json's when there is none. */
export async function businessName(db?: Db): Promise<string> {
  const [row] = await query<{ name: string }>("select name from business_profile where id = 1", [], db).catch(() => []);
  return row?.name ?? brandName(DEFAULT_LOCALE);
}

export function newTotpSecret(email: string, issuer: string = brandName(DEFAULT_LOCALE)): { secret: string; uri: string } {
  const secret = generateSecret();
  return { secret, uri: generateURI({ issuer, label: email, secret }) };
}

export async function createSession(
  staffId: number,
  device: string | null,
  db: Db = getPool(),
): Promise<{ raw: string; expiresAt: Date }> {
  const raw = newRawToken();
  const [row] = await query<{ expiresAt: Date }>(
    `insert into staff_sessions (staff_id, session_hash, device, expires_at)
     values ($1, $2, left($3, 200), now() + make_interval(days => $4::int))
     returning expires_at as "expiresAt"`,
    [staffId, secretHash(raw), device, SESSION_DAYS],
    db,
  );
  return { raw, expiresAt: row!.expiresAt };
}

/**
 * The staff member behind a session cookie, or null. Each use pushes the
 * expiry 30 days ahead (at most once an hour, to spare writes).
 */
export async function resolveSession(raw: string | undefined, db: Db = getPool()): Promise<Staff | null> {
  if (!raw || !/^[\w-]{20,100}$/.test(raw)) return null;
  const [row] = await query<Staff>(
    `with session as (
       update staff_sessions set expires_at = now() + make_interval(days => $2::int)
       where session_hash = $1 and expires_at > now()
         and expires_at < now() + make_interval(days => $2::int) - interval '1 hour'
       returning staff_id)
     select s.id::int, s.email, s.role from staff s
     where s.id = coalesce((select staff_id from session),
                           (select staff_id from staff_sessions where session_hash = $1 and expires_at > now()))`,
    [secretHash(raw), SESSION_DAYS],
    db,
  );
  return row ?? null;
}

export async function revokeSession(raw: string | undefined, db: Db = getPool()): Promise<void> {
  if (!raw) return;
  await query("delete from staff_sessions where session_hash = $1", [secretHash(raw)], db);
}

/**
 * Makes a staff account, or resets the password and authenticator key of the
 * one with this email. A new account gets `role`; an existing one keeps its
 * role unless one is given.
 */
export async function saveStaff(
  email: string,
  passwordHash: string,
  totpSecret: string,
  db?: Db,
  role?: Role,
): Promise<void> {
  await query(
    `insert into staff (email, password_hash, totp_secret, role) values ($1, $2, $3, coalesce($4, 'owner'))
     on conflict (email) do update set password_hash = excluded.password_hash, totp_secret = excluded.totp_secret,
       totp_last_step = null, failed_logins = 0, locked_until = null, role = coalesce($4, staff.role)`,
    [email, passwordHash, totpSecret, role ?? null],
    db,
  );
}
