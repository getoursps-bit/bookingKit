import { generateSecret, generateURI, verify as verifyTotp } from "otplib";
import type { Locale } from "../../../i18n/locales";
import { writeAudit } from "../audit";
import { getConfig } from "../config";
import { type Db, getPool, query, withTransaction } from "../db";
import { newRawToken, secretHash } from "../identity/hash";
import { Notify } from "../notify";
import { normalizePhone } from "../links";
import { claimOne } from "../outbox";
import { businessName, hashPassword, MIN_PASSWORD_LENGTH } from "./auth";
import { isRole, type Role } from "./permissions";

// R9.1 and R9.4: the people who can sign in to the owner area. The owner
// invites someone by email with a role; the person opens the link, chooses a
// password and adds the authenticator key, then signs in as usual. The owner
// can change a role, sign someone out of every device, or remove them. There
// is always at least one owner: the last one cannot be demoted or removed.
//
// The number of seats (R9.5) is not limited yet: it waits for the owner of
// the kit's decision between a signed licence and a plain number.

export const INVITE_DAYS = 7;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type StaffMember = {
  id: number;
  email: string;
  /** WhatsApp number for login codes (D17), E.164. */
  phone: string | null;
  role: Role;
  createdAt: Date;
  /** About when they last used the owner area (sessions renew at most hourly), or null if never. */
  lastSeenAt: Date | null;
  /** Devices signed in now. */
  sessions: number;
};

export type Invite = { id: number; email: string; role: Role; expiresAt: Date; createdAt: Date };

/** Everyone who can sign in, owners first, then by email. */
export async function listStaff(db: Db = getPool()): Promise<StaffMember[]> {
  return query<StaffMember>(
    `select s.id::int, s.email, s.phone_e164 as phone, s.role, s.created_at as "createdAt",
       (select max(expires_at) - interval '30 days' from staff_sessions where staff_id = s.id) as "lastSeenAt",
       (select count(*)::int from staff_sessions where staff_id = s.id and expires_at > now()) as sessions
     from staff s
     order by array_position(array['owner', 'manager', 'reception', 'viewer'], s.role), lower(s.email)`,
    [],
    db,
  );
}

/** Invitations not yet accepted and not expired, newest first. */
export async function listInvites(db: Db = getPool()): Promise<Invite[]> {
  return query<Invite>(
    `select id::int, email, role, expires_at as "expiresAt", created_at as "createdAt"
     from staff_invites where expires_at > now() order by created_at desc`,
    [],
    db,
  );
}

export type InviteResult =
  { ok: true; link: string; emailed: boolean } | { ok: false; reason: "invalid" | "StaffExists" | "Seats" };

/**
 * R9.5: how many people may have access to the owner area. A plain number in
 * the server's environment, `STAFF_SEATS` (decided 2026-12-11), so the owner
 * area and the database cannot raise it. Unset, a site has one seat.
 */
export function staffSeats(): number {
  return getConfig().STAFF_SEATS;
}

/** Seats taken: everyone with access, and the invitations still waiting (but not one to `replacing`, which a new invitation replaces). */
export async function seatsUsed(db: Db = getPool(), replacing?: string): Promise<number> {
  const [row] = await query<{ used: number }>(
    `select (select count(*) from staff)::int
          + (select count(*) from staff_invites where expires_at > now() and lower(email) <> coalesce($1, ''))::int as used`,
    [replacing ?? null],
    db,
  );
  return row?.used ?? 0;
}

/**
 * Invites a person by email with a role. A new invitation to the same address
 * replaces the old one, so only the newest link works. The link is emailed
 * when email is set up, and returned either way, so the owner can also send
 * it herself (by WhatsApp, say). Only the token's hash is stored.
 */
export async function createInvite(
  input: { email: string; role: string; invitedBy: number; locale: Locale },
  db: Db = getPool(),
): Promise<InviteResult> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200 || !isRole(input.role)) return { ok: false, reason: "invalid" };
  const role = input.role;
  const [existing] = await query("select 1 from staff where lower(email) = $1", [email], db);
  if (existing) return { ok: false, reason: "StaffExists" };
  if ((await seatsUsed(db, email)) >= staffSeats()) return { ok: false, reason: "Seats" };

  const raw = newRawToken();
  const link = new URL(`/admin/invite/${raw}`, getConfig().APP_BASE_URL).toString();
  const inviteId = await withTransaction(async (client) => {
    await query("delete from staff_invites where lower(email) = $1", [email], client);
    const [row] = await query<{ id: number }>(
      `insert into staff_invites (email, role, token_hash, invited_by, expires_at)
       values ($1, $2, $3, $4, now() + make_interval(days => $5::int)) returning id::int`,
      [email, role, secretHash(`invite:${raw}`), input.invitedBy, INVITE_DAYS],
      client,
    );
    await writeAudit(client, {
      staffId: input.invitedBy,
      actor: "staff",
      entity: "staff_invites",
      entityId: row!.id,
      action: "invite",
      after: { email, role },
    });
    return row!.id;
  }, db);

  const [id] = await Notify.queue([{ kind: "staff_invite", templateKey: "staff_invite", data: { inviteId } }], db);
  const claimed = id ? await claimOne(id, db) : null;
  const sent = claimed
    ? await Notify.send(claimed, { phone: null, email, prefer: "email", locale: input.locale }, { link }, { db })
    : null;
  return { ok: true, link, emailed: sent?.ok === true };
}

/**
 * The first owner's invitation, made by the setup page while there is no staff
 * account: nobody invites and no email is sent; the page opens the link at once.
 */
export async function createOwnerInvite(email: string, db: Db = getPool()): Promise<{ ok: true; path: string } | { ok: false }> {
  const address = email.trim().toLowerCase();
  if (!EMAIL.test(address) || address.length > 200) return { ok: false };
  const raw = newRawToken();
  await withTransaction(async (client) => {
    await query("delete from staff_invites", [], client);
    const [row] = await query<{ id: number }>(
      `insert into staff_invites (email, role, token_hash, invited_by, expires_at)
       values ($1, 'owner', $2, null, now() + make_interval(days => $3::int)) returning id::int`,
      [address, secretHash(`invite:${raw}`), INVITE_DAYS],
      client,
    );
    await writeAudit(client, {
      staffId: null,
      actor: "system",
      entity: "staff_invites",
      entityId: row!.id,
      action: "invite",
      after: { email: address, role: "owner", by: "setup" },
    });
  }, db);
  return { ok: true, path: `/admin/invite/${raw}` };
}

/** Withdraws an invitation; its link stops working. */
export async function cancelInvite(id: number, by: number, db: Db = getPool()): Promise<boolean> {
  return withTransaction(async (client) => {
    const [row] = await query<{ email: string; role: string }>(
      "delete from staff_invites where id = $1 returning email, role",
      [id],
      client,
    );
    if (!row) return false;
    await writeAudit(client, {
      staffId: by,
      actor: "staff",
      entity: "staff_invites",
      entityId: id,
      action: "cancel",
      before: row,
    });
    return true;
  }, db);
}

export type OpenInvite = { email: string; role: Role; key: string; uri: string };

/**
 * The invitation behind a link, with the authenticator key the person adds to
 * their app. The key is made the first time the link is opened and kept, so
 * reloading the page shows the same one. Null for an unknown or expired link.
 */
export async function openInvite(raw: string, db: Db = getPool()): Promise<OpenInvite | null> {
  if (!/^[\w-]{20,100}$/.test(raw)) return null;
  const [row] = await query<{ email: string; role: Role; secret: string }>(
    `update staff_invites set totp_secret = coalesce(totp_secret, $2)
     where token_hash = $1 and expires_at > now()
     returning email, role, totp_secret as secret`,
    [secretHash(`invite:${raw}`), generateSecret()],
    db,
  );
  if (!row) return null;
  return {
    email: row.email,
    role: row.role,
    key: row.secret,
    uri: generateURI({ issuer: await businessName(db), label: row.email, secret: row.secret }),
  };
}

export type AcceptResult =
  { ok: true; staffId: number } | { ok: false; reason: "Gone" | "Short" | "Code" | "StaffExists" | "Seats" | "Phone" };

/**
 * Accepts an invitation: the person chose a password and typed a code from
 * the authenticator app, which proves the key was added. Makes the staff
 * account with the invited role and deletes the invitation, in one
 * transaction, so a link works once.
 */
export async function acceptInvite(
  raw: string,
  input: { password: string; code: string; phone?: string },
  db: Db = getPool(),
): Promise<AcceptResult> {
  if (!/^[\w-]{20,100}$/.test(raw)) return { ok: false, reason: "Gone" };
  if (input.password.length < MIN_PASSWORD_LENGTH) return { ok: false, reason: "Short" };
  // Optional: a WhatsApp number for the login code (D17).
  const phone = input.phone?.trim() ? normalizePhone(input.phone) : null;
  if (input.phone?.trim() && !phone) return { ok: false, reason: "Phone" };
  const tokenHash = secretHash(`invite:${raw}`);
  const [invite] = await query<{ secret: string | null }>(
    "select totp_secret as secret from staff_invites where token_hash = $1 and expires_at > now()",
    [tokenHash],
    db,
  );
  if (!invite) return { ok: false, reason: "Gone" };
  if (!invite.secret || !/^\d{6}$/.test(input.code)) return { ok: false, reason: "Code" };
  const checked = await verifyTotp({ secret: invite.secret, token: input.code, epochTolerance: 30 }).catch(() => null);
  if (!checked?.valid) return { ok: false, reason: "Code" };
  const passwordHash = await hashPassword(input.password);

  return withTransaction(async (client): Promise<AcceptResult> => {
    // The seats are counted again under the lock: the limit may have been lowered since the invitation.
    await client.query("lock table staff in share row exclusive mode");
    const [{ people } = { people: 0 }] = await query<{ people: number }>("select count(*)::int as people from staff", [], client);
    if (people >= staffSeats()) return { ok: false, reason: "Seats" };
    const [row] = await query<{ id: number; email: string; role: Role; invitedBy: number | null }>(
      `delete from staff_invites where token_hash = $1 and expires_at > now()
       returning id::int, email, role, invited_by::int as "invitedBy"`,
      [tokenHash],
      client,
    );
    if (!row) return { ok: false, reason: "Gone" };
    const step = Math.floor(Date.now() / 30_000) + (checked.delta ?? 0);
    const [staff] = await query<{ id: number }>(
      `insert into staff (email, password_hash, totp_secret, totp_last_step, role, invited_by, phone_e164)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (email) do nothing returning id::int`,
      [row.email, passwordHash, invite.secret, step, row.role, row.invitedBy, phone],
      client,
    );
    if (!staff) return { ok: false, reason: "StaffExists" };
    await writeAudit(client, {
      staffId: staff.id,
      actor: "staff",
      entity: "staff",
      entityId: staff.id,
      action: "join",
      after: { email: row.email, role: row.role, invitedBy: row.invitedBy },
    });
    return { ok: true, staffId: staff.id };
  }, db);
}

export type TeamChange = { ok: true } | { ok: false; reason: "NotFound" | "LastOwner" | "Self" | "invalid" };

/** Locks the staff table for the change, so two owners demoting each other at once cannot leave none. */
async function lockedOwners(client: Db): Promise<number> {
  await query("lock table staff in share row exclusive mode", [], client);
  const [row] = await query<{ count: number }>(
    "select count(*)::int as count from staff where role = 'owner'",
    [],
    client,
  );
  return row?.count ?? 0;
}

/** Gives a staff member another role. Nobody changes their own, and the last owner stays an owner. */
export async function changeRole(targetId: number, role: string, by: number, db: Db = getPool()): Promise<TeamChange> {
  if (!isRole(role)) return { ok: false, reason: "invalid" };
  if (targetId === by) return { ok: false, reason: "Self" };
  return withTransaction(async (client): Promise<TeamChange> => {
    const owners = await lockedOwners(client);
    const [target] = await query<{ role: Role }>("select role from staff where id = $1", [targetId], client);
    if (!target) return { ok: false, reason: "NotFound" };
    if (target.role === role) return { ok: true };
    if (target.role === "owner" && owners <= 1) return { ok: false, reason: "LastOwner" };
    await query("update staff set role = $2 where id = $1", [targetId, role], client);
    await writeAudit(client, {
      staffId: by,
      actor: "staff",
      entity: "staff",
      entityId: targetId,
      action: "role",
      before: { role: target.role },
      after: { role },
    });
    return { ok: true };
  }, db);
}

/** Ends every session of a staff member: each of their devices has to log in again. */
export async function signOutEverywhere(targetId: number, by: number, db: Db = getPool()): Promise<TeamChange> {
  return withTransaction(async (client): Promise<TeamChange> => {
    const [target] = await query("select 1 from staff where id = $1", [targetId], client);
    if (!target) return { ok: false, reason: "NotFound" };
    await query("delete from staff_sessions where staff_id = $1", [targetId], client);
    await writeAudit(client, { staffId: by, actor: "staff", entity: "staff", entityId: targetId, action: "sign_out" });
    return { ok: true };
  }, db);
}

/**
 * Removes a staff member: their account, sessions and alert devices go; the
 * audit log keeps what they did. Nobody removes themselves, and the last owner
 * stays.
 */
export async function removeStaff(targetId: number, by: number, db: Db = getPool()): Promise<TeamChange> {
  if (targetId === by) return { ok: false, reason: "Self" };
  return withTransaction(async (client): Promise<TeamChange> => {
    const owners = await lockedOwners(client);
    const [target] = await query<{ email: string; role: Role }>(
      "select email, role from staff where id = $1",
      [targetId],
      client,
    );
    if (!target) return { ok: false, reason: "NotFound" };
    if (target.role === "owner" && owners <= 1) return { ok: false, reason: "LastOwner" };
    await query("delete from staff where id = $1", [targetId], client);
    await writeAudit(client, {
      staffId: by,
      actor: "staff",
      entity: "staff",
      entityId: targetId,
      action: "remove",
      before: target,
    });
    return { ok: true };
  }, db);
}
