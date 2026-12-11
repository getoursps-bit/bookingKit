import type pg from "pg";
import { describe, expect, it } from "vitest";
import { testDbAvailable, withMigratedSchema } from "../setup/db";
import {
  ARCHIVE_DAYS,
  archiveBookings,
  cancelBookings,
  listBookings,
  purgeArchived,
  purgeDate,
  restoreBookings,
} from "@/core/booking/archive";
import { bookingsBetween, customerBookings, listCustomers } from "@/core/booking/owner-data";
import { removeTimeOff } from "@/core/booking/catalog";
import { pickedIds } from "@/core/platform/bulk";
import { localDateTimeToUtc } from "@/core/platform/time";

// R2: deleting bookings, one or many. A deleted booking is archived for
// ARCHIVE_DAYS (restorable), then deleted for good; one that still holds a
// future time is cancelled first and the customer told.

const hasDb = await testDbAvailable();

// A fixed "now": Tuesday 27 October 2026, 14:00 in Israel.
const NOW = localDateTimeToUtc("2026-10-27", "14:00");
const at = (date: string, time = "10:00") => localDateTimeToUtc(date, time);
const DAY_MS = 86_400_000;

async function addStaff(pool: pg.Pool): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    "insert into staff (email, password_hash, totp_secret) values ('archive@example.test', 'x', 'x') returning id::int",
  );
  return rows[0]!.id;
}

async function addCustomer(pool: pg.Pool, name: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `insert into customers (display_name, phone_e164, source) values ($1, '+972555090101', 'online') returning id::int`,
    [name],
  );
  return rows[0]!.id;
}

async function addBooking(pool: pg.Pool, customerId: number, start: Date, status: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `insert into appointments (customer_id, starts_at, ends_at, status, created_by, hold_expires_at)
     values ($1, $2, $2::timestamptz + interval '30 minutes', $3, 'owner',
             case when $3 = 'held' then $2::timestamptz else null end) returning id::int`,
    [customerId, start, status],
  );
  return rows[0]!.id;
}

describe("pickedIds", () => {
  it("reads the ticked rows and an `ids` list, without repeats or junk", () => {
    expect(pickedIds({ "pick.3": "on", "pick.7": "on", "pick.x": "on", other: "1", ids: "7,9, 12,abc,0" })).toEqual([
      3, 7, 9, 12,
    ]);
    expect(pickedIds({})).toEqual([]);
    expect(pickedIds({ ids: "1,2,3,4" }, 2)).toEqual([1, 2]);
  });
});

describe.skipIf(!hasDb)("archiving bookings", () => {
  it("cancels a future booking first, tells the customer, hides archived bookings and skips holds", async () => {
    await withMigratedSchema(async (pool) => {
      const staff = await addStaff(pool);
      const customer = await addCustomer(pool, "e2e Archive");
      const past = await addBooking(pool, customer, at("2026-10-20"), "completed");
      const future = await addBooking(pool, customer, at("2026-11-03"), "confirmed");
      const hold = await addBooking(pool, customer, at("2026-11-04"), "held");

      expect(await archiveBookings([past, future, hold, 999_999], staff, pool, NOW)).toEqual({ done: 2, skipped: 2 });

      const { rows } = await pool.query<{ id: number; status: string; archived: boolean; by: number | null }>(
        "select id::int, status, archived_at is not null as archived, archived_by::int as by from appointments where customer_id = $1 order by id",
        [customer],
      );
      expect(rows).toEqual([
        { id: past, status: "completed", archived: true, by: staff },
        { id: future, status: "cancelled", archived: true, by: staff },
        { id: hold, status: "held", archived: false, by: null },
      ]);
      // The customer of the future booking was told it is cancelled.
      const told = await pool.query(
        "select data from message_outbox where appointment_id = $1 and kind = 'owner_change'",
        [future],
      );
      expect(told.rows.map((row) => row.data.change)).toEqual(["cancelled"]);
      const audit = await pool.query(
        "select entity_id from audit_log where entity = 'appointments' and action = 'archive' order by id",
      );
      expect(audit.rows.map((row) => Number(row.entity_id))).toEqual([past, future]);

      // Gone from the calendar, the customer's record and the counts; listed under "archived".
      expect((await bookingsBetween(at("2026-10-01"), at("2026-12-01"), {}, pool)).map((row) => row.id)).not.toContain(
        past,
      );
      expect(await customerBookings(customer, undefined, pool)).toEqual([]);
      const listed = (await listCustomers({ q: "e2e Archive", now: NOW }, pool)).rows[0];
      expect(listed?.bookings).toBe(0);
      expect((await listBookings({ view: "archived", now: NOW }, pool)).rows.map((row) => row.id).sort()).toEqual(
        [past, future].sort(),
      );
      expect((await listBookings({ view: "past", now: NOW }, pool)).rows.map((row) => row.id)).not.toContain(past);

      // Archiving again changes nothing.
      expect(await archiveBookings([past], staff, pool, NOW)).toEqual({ done: 0, skipped: 1 });
    });
  });

  it("restores archived bookings as they were", async () => {
    await withMigratedSchema(async (pool) => {
      const staff = await addStaff(pool);
      const customer = await addCustomer(pool, "e2e Restore");
      const past = await addBooking(pool, customer, at("2026-10-20"), "no_show");
      await archiveBookings([past], staff, pool, NOW);

      expect(await restoreBookings([past, 999_999], staff, pool)).toEqual({ done: 1, skipped: 1 });
      expect((await listBookings({ view: "past", now: NOW }, pool)).rows.find((row) => row.id === past)).toMatchObject({
        status: "no_show",
        archivedAt: null,
      });
      const audit = await pool.query(
        "select action from audit_log where entity = 'appointments' and entity_id = $1 order by id",
        [String(past)],
      );
      expect(audit.rows.map((row) => row.action)).toEqual(["archive", "restore"]);
    });
  });

  it(`deletes for good what was archived more than ${ARCHIVE_DAYS} days ago`, async () => {
    await withMigratedSchema(async (pool) => {
      const staff = await addStaff(pool);
      const customer = await addCustomer(pool, "e2e Purge");
      const old = await addBooking(pool, customer, at("2026-08-01"), "completed");
      const recent = await addBooking(pool, customer, at("2026-08-02"), "completed");
      await archiveBookings([old], staff, pool, new Date(NOW.getTime() - (ARCHIVE_DAYS + 1) * DAY_MS));
      await archiveBookings([recent], staff, pool, new Date(NOW.getTime() - (ARCHIVE_DAYS - 1) * DAY_MS));
      expect(purgeDate(new Date(0)).getTime()).toBe(ARCHIVE_DAYS * DAY_MS);

      expect(await purgeArchived(NOW, pool)).toBe(1);
      const left = await pool.query("select id::int from appointments where customer_id = $1", [customer]);
      expect(left.rows.map((row) => row.id)).toEqual([recent]);
      const audit = await pool.query(
        "select actor from audit_log where entity = 'appointments' and action = 'delete' and entity_id = $1",
        [String(old)],
      );
      expect(audit.rows).toEqual([{ actor: "system" }]);
    });
  });

  it("cancels many bookings at once, skipping those that are over", async () => {
    await withMigratedSchema(async (pool) => {
      const staff = await addStaff(pool);
      const customer = await addCustomer(pool, "e2e Cancel Many");
      const a = await addBooking(pool, customer, at("2026-11-03"), "confirmed");
      const b = await addBooking(pool, customer, at("2026-11-04"), "pending");
      const done = await addBooking(pool, customer, at("2026-10-20"), "completed");
      expect(await cancelBookings([a, b, done], true, staff, pool, NOW)).toEqual({ done: 2, skipped: 1 });
      const { rows } = await pool.query("select status from appointments where id = any($1::bigint[]) order by id", [
        [a, b, done],
      ]);
      expect(rows.map((row) => row.status)).toEqual(["cancelled", "cancelled", "completed"]);
    });
  });

  it("deletes several days off at once, one audit row each", async () => {
    await withMigratedSchema(async (pool) => {
      const staff = await addStaff(pool);
      const { rows } = await pool.query<{ id: number }>(
        `insert into time_off (starts_at, ends_at, reason) values ($1, $2, 'a'), ($3, $4, 'b'), ($5, $6, 'c') returning id::int`,
        [
          at("2026-12-01", "00:00"),
          at("2026-12-02", "00:00"),
          at("2026-12-05", "00:00"),
          at("2026-12-06", "00:00"),
          at("2026-12-09", "00:00"),
          at("2026-12-10", "00:00"),
        ],
      );
      const [a, b, c] = rows.map((row) => row.id) as [number, number, number];
      expect(await removeTimeOff([a, b], { staffId: staff, db: pool })).toBe(2);
      const left = await pool.query("select id::int from time_off where id = any($1::bigint[])", [[a, b, c]]);
      expect(left.rows.map((row) => row.id)).toEqual([c]);
      const audit = await pool.query(
        "select count(*)::int as n from audit_log where entity = 'time_off' and action = 'delete'",
      );
      expect(audit.rows[0].n).toBe(2);
    });
  });
});
