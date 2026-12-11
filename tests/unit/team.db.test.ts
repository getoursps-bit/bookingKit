import { generate } from "otplib";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { createSession, hashPassword, newTotpSecret, resolveSession } from "@/core/platform/staff/auth";
import { allPermissions, permissionsOf, roleCan, ROLES } from "@/core/platform/staff/permissions";
import { resetConfigForTests } from "@/core/platform/config";
import {
  acceptInvite,
  cancelInvite,
  changeRole,
  createInvite,
  listInvites,
  listStaff,
  openInvite,
  removeStaff,
  seatsUsed,
  signOutEverywhere,
  staffSeats,
} from "@/core/platform/staff/team";
import { testDbAvailable, withMigratedSchema } from "../setup/db";

const hasDb = await testDbAvailable();

// A made-up test password; never a real one.
const PASSWORD = "test-password-not-real";

async function addStaff(pool: pg.Pool, email: string, role?: string) {
  const totp = newTotpSecret(email);
  const { rows } = await pool.query<{ id: number }>(
    role
      ? "insert into staff (email, password_hash, totp_secret, role) values ($1, $2, $3, $4) returning id::int"
      : "insert into staff (email, password_hash, totp_secret) values ($1, $2, $3) returning id::int",
    role ? [email, await hashPassword(PASSWORD), totp.secret, role] : [email, await hashPassword(PASSWORD), totp.secret],
  );
  return rows[0]!.id;
}

/** The token at the end of an invitation link. */
const tokenOf = (link: string) => link.split("/").pop()!;

describe("roles and permissions (R9.2)", () => {
  it("gives the owner everything, the manager all but the team", () => {
    for (const permission of allPermissions().keys()) expect(roleCan("owner", permission)).toBe(true);
    expect(roleCan("owner", "something.unknown")).toBe(true);
    expect(roleCan("manager", "settings.edit")).toBe(true);
    expect(roleCan("manager", "customers.data")).toBe(true);
    expect(roleCan("manager", "staff.manage")).toBe(false);
  });

  it("keeps reception to the calendar, bookings and customers", () => {
    expect(permissionsOf("reception").sort()).toEqual(["bookings.manage", "bookings.view", "customers.edit", "customers.view"]);
    for (const denied of ["settings.edit", "content.edit", "hours.edit", "stats.view", "customers.data", "staff.manage", "bookings.archive"]) {
      expect(roleCan("reception", denied)).toBe(false);
    }
  });

  it("lets a viewer look and change nothing", () => {
    expect(permissionsOf("viewer").sort()).toEqual(["bookings.view", "customers.view", "stats.view"]);
  });

  it("refuses a permission nobody declared, except to the owner", () => {
    for (const role of ROLES.filter((role) => role !== "owner")) expect(roleCan(role, "made.up")).toBe(false);
  });
});

describe.skipIf(!hasDb)("the team (R9.1, R9.4)", () => {
  it("makes accounts that existed before roles owners, and the session carries the role", async () => {
    await withMigratedSchema(async (pool) => {
      const id = await addStaff(pool, "first@example.test");
      const session = await createSession(id, null, pool);
      expect(await resolveSession(session.raw, pool)).toEqual({ id, email: "first@example.test", role: "owner" });
    });
  });

  it("invites by email, and the link makes an account with the role once", async () => {
    await withMigratedSchema(async (pool) => {
      const owner = await addStaff(pool, "owner@example.test");
      expect(await createInvite({ email: "not-an-email", role: "reception", invitedBy: owner, locale: DEFAULT_LOCALE }, pool)).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(await createInvite({ email: "new@example.test", role: "boss", invitedBy: owner, locale: DEFAULT_LOCALE }, pool)).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(await createInvite({ email: "Owner@Example.test", role: "viewer", invitedBy: owner, locale: DEFAULT_LOCALE }, pool)).toEqual({
        ok: false,
        reason: "StaffExists",
      });

      const invited = await createInvite({ email: "New@Example.test", role: "reception", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
      if (!invited.ok) throw new Error("invite refused");
      expect(invited.emailed).toBe(true);
      const token = tokenOf(invited.link);
      // The email carries the link; the database only the token's hash.
      const mail = await pool.query<{ body: string }>("select body from fake_messages where template_key = 'staff_invite'");
      expect(mail.rows[0]?.body).toContain(invited.link);
      expect(JSON.stringify((await pool.query("select * from staff_invites")).rows)).not.toContain(token);
      expect(await listInvites(pool)).toMatchObject([{ email: "new@example.test", role: "reception" }]);

      // The key stays the same when the page is opened again.
      const opened = await openInvite(token, pool);
      expect(opened).toMatchObject({ email: "new@example.test", role: "reception" });
      expect((await openInvite(token, pool))?.key).toBe(opened!.key);
      expect(await openInvite("x".repeat(43), pool)).toBeNull();

      expect(await acceptInvite(token, { password: "short", code: "000000" }, pool)).toEqual({ ok: false, reason: "Short" });
      expect(await acceptInvite(token, { password: PASSWORD, code: "000000" }, pool)).toEqual({ ok: false, reason: "Code" });
      const accepted = await acceptInvite(token, { password: PASSWORD, code: await generate({ secret: opened!.key }) }, pool);
      expect(accepted.ok).toBe(true);
      expect(await acceptInvite(token, { password: PASSWORD, code: await generate({ secret: opened!.key }) }, pool)).toEqual({
        ok: false,
        reason: "Gone",
      });

      const people = await listStaff(pool);
      expect(people.map((person) => [person.email, person.role])).toEqual([
        ["owner@example.test", "owner"],
        ["new@example.test", "reception"],
      ]);
      expect(await listInvites(pool)).toEqual([]);
      const audit = await pool.query("select action from audit_log where entity in ('staff', 'staff_invites') order by id");
      expect(audit.rows.map((row) => row.action)).toEqual(["invite", "join"]);
    });
  });

  it("lets only the newest invitation to an address work, and a withdrawn one stops", async () => {
    await withMigratedSchema(async (pool) => {
      const owner = await addStaff(pool, "owner@example.test");
      const first = await createInvite({ email: "a@example.test", role: "viewer", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
      const second = await createInvite({ email: "a@example.test", role: "manager", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
      if (!first.ok || !second.ok) throw new Error("invite refused");
      expect(await openInvite(tokenOf(first.link), pool)).toBeNull();
      expect(await openInvite(tokenOf(second.link), pool)).toMatchObject({ role: "manager" });
      const [invite] = await listInvites(pool);
      expect(await cancelInvite(invite!.id, owner, pool)).toBe(true);
      expect(await openInvite(tokenOf(second.link), pool)).toBeNull();
    });
  });

  it("refuses an expired invitation", async () => {
    await withMigratedSchema(async (pool) => {
      const owner = await addStaff(pool, "owner@example.test");
      const invited = await createInvite({ email: "late@example.test", role: "viewer", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
      if (!invited.ok) throw new Error("invite refused");
      await pool.query("update staff_invites set expires_at = now() - interval '1 minute'");
      expect(await openInvite(tokenOf(invited.link), pool)).toBeNull();
      expect(await acceptInvite(tokenOf(invited.link), { password: PASSWORD, code: "123456" }, pool)).toEqual({ ok: false, reason: "Gone" });
    });
  });

  it("changes roles but always keeps one owner, and nobody changes their own", async () => {
    await withMigratedSchema(async (pool) => {
      const owner = await addStaff(pool, "owner@example.test");
      const helper = await addStaff(pool, "helper@example.test", "reception");
      expect(await changeRole(owner, "manager", owner, pool)).toEqual({ ok: false, reason: "Self" });
      expect(await changeRole(helper, "boss", owner, pool)).toEqual({ ok: false, reason: "invalid" });
      expect(await changeRole(helper, "owner", owner, pool)).toEqual({ ok: true });
      // Two owners now: one may demote the other, but not the last one left.
      expect(await changeRole(owner, "viewer", helper, pool)).toEqual({ ok: true });
      expect(await changeRole(999_999, "viewer", helper, pool)).toEqual({ ok: false, reason: "NotFound" });
      await pool.query("update staff set role = 'owner' where id = $1", [owner]);
      await pool.query("update staff set role = 'manager' where id = $1", [helper]);
      expect(await changeRole(owner, "viewer", helper, pool)).toEqual({ ok: false, reason: "LastOwner" });
      const audit = await pool.query("select before, after from audit_log where action = 'role' order by id");
      expect(audit.rows[0]).toEqual({ before: { role: "reception" }, after: { role: "owner" } });
    });
  });

  it("signs someone out everywhere and removes them, but never the last owner or oneself", async () => {
    await withMigratedSchema(async (pool) => {
      const owner = await addStaff(pool, "owner@example.test");
      const helper = await addStaff(pool, "helper@example.test", "manager");
      const session = await createSession(helper, null, pool);
      await createSession(helper, null, pool);

      expect(await signOutEverywhere(helper, owner, pool)).toEqual({ ok: true });
      expect(await resolveSession(session.raw, pool)).toBeNull();

      expect(await removeStaff(owner, owner, pool)).toEqual({ ok: false, reason: "Self" });
      expect(await removeStaff(owner, helper, pool)).toEqual({ ok: false, reason: "LastOwner" });
      await createSession(helper, null, pool);
      expect(await removeStaff(helper, owner, pool)).toEqual({ ok: true });
      expect((await listStaff(pool)).map((person) => person.email)).toEqual(["owner@example.test"]);
      expect((await pool.query("select 1 from staff_sessions where staff_id = $1", [helper])).rowCount).toBe(0);
      const audit = await pool.query("select action, before from audit_log where action = 'remove'");
      expect(audit.rows).toEqual([{ action: "remove", before: { email: "helper@example.test", role: "manager" } }]);
    });
  });

  it("keeps to the plan's seats (R9.5): waiting invitations count, and a lowered limit stops an accept", async () => {
    const before = process.env.STAFF_SEATS;
    try {
      process.env.STAFF_SEATS = "2";
      resetConfigForTests();
      await withMigratedSchema(async (pool) => {
        const owner = await addStaff(pool, "owner@example.test");
        expect(staffSeats()).toBe(2);
        const first = await createInvite({ email: "one@example.test", role: "reception", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
        expect(first.ok).toBe(true);
        expect(await seatsUsed(pool)).toBe(2);
        expect(await createInvite({ email: "two@example.test", role: "viewer", invitedBy: owner, locale: DEFAULT_LOCALE }, pool)).toEqual({
          ok: false,
          reason: "Seats",
        });
        // Inviting the same address again replaces its invitation, so it needs no new seat.
        const again = await createInvite({ email: "one@example.test", role: "viewer", invitedBy: owner, locale: DEFAULT_LOCALE }, pool);
        expect(again.ok).toBe(true);

        process.env.STAFF_SEATS = "1";
        resetConfigForTests();
        const token = tokenOf((again as { link: string }).link);
        const opened = await openInvite(token, pool);
        expect(await acceptInvite(token, { password: PASSWORD, code: await generate({ secret: opened!.key }) }, pool)).toEqual({
          ok: false,
          reason: "Seats",
        });
        expect(await listInvites(pool)).toHaveLength(1);
      });
    } finally {
      if (before === undefined) delete process.env.STAFF_SEATS;
      else process.env.STAFF_SEATS = before;
      resetConfigForTests();
    }
  });
});
