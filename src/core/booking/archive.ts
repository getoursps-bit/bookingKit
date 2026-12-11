// R2: deleting bookings, one or many. A deleted booking is archived first:
// hidden from the calendar, the lists and the statistics, restorable for
// ARCHIVE_DAYS, then deleted for good by the worker (decided 2026-12-11).
// A booking that still holds a future time is cancelled through the normal
// path first, so the customer is told and the time is freed (R2.4).
import { type Db, getPool, query, withTransaction } from "../platform/db";
import { writeAudit } from "../platform/audit";
import { extensions } from "@/extension/registry";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/locales";
import { translatedSql } from "../platform/translation";
import * as appointments from "./appointments";
import { ownerCancel } from "./owner";

export const ARCHIVE_DAYS = 30;
const DAY_MS = 86_400_000;

export const BOOKING_VIEWS = ["upcoming", "past", "archived"] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number];
export const BOOKINGS_PER_PAGE = 50;

export type BookingListRow = {
  id: number;
  start: Date;
  status: appointments.AppointmentStatus;
  customerId: number;
  customerName: string;
  services: string;
  archivedAt: Date | null;
};

export type BookingList = { rows: BookingListRow[]; total: number; page: number; pages: number };

const WHERE: Record<BookingView, string> = {
  upcoming: `a.archived_at is null and a.status in ('pending', 'confirmed') and a.starts_at >= $1`,
  past: `a.archived_at is null and (a.status in ('completed', 'no_show', 'cancelled')
           or (a.status in ('pending', 'confirmed') and a.starts_at < $1))`,
  archived: `a.archived_at is not null and $1::timestamptz is not null`,
};

const ORDER: Record<BookingView, string> = {
  upcoming: "a.starts_at, a.id",
  past: "a.starts_at desc, a.id desc",
  archived: "a.archived_at desc, a.id desc",
};

/** One page of the owner's bookings list: what is coming, what has passed, or what is archived. */
export async function listBookings(
  options: { view?: BookingView; page?: number; now?: Date; locale?: Locale } = {},
  db: Db = getPool(),
): Promise<BookingList> {
  const view = options.view ?? "upcoming";
  const now = options.now ?? new Date();
  const [{ total } = { total: 0 }] = await query<{ total: number }>(
    `select count(*)::int as total from appointments a where ${WHERE[view]}`,
    [now],
    db,
  );
  const pages = Math.max(1, Math.ceil(total / BOOKINGS_PER_PAGE));
  const page = Math.min(Math.max(1, Math.floor(options.page ?? 1)), pages);
  const name = translatedSql("service", "name", "s.id", "s.name_he", options.locale ?? DEFAULT_LOCALE);
  const rows = await query<BookingListRow>(
    `select a.id::int, a.starts_at as start, a.status, a.customer_id::int as "customerId",
       c.display_name as "customerName", a.archived_at as "archivedAt",
       coalesce((select string_agg(${name}, ', ' order by ap.position)
                 from appointment_lines ap join services s on s.id = ap.service_id
                 where ap.appointment_id = a.id), '') as services
     from appointments a join customers c on c.id = a.customer_id
     where ${WHERE[view]}
     order by ${ORDER[view]}
     limit ${BOOKINGS_PER_PAGE} offset $2`,
    [now, (page - 1) * BOOKINGS_PER_PAGE],
    db,
  );
  return { rows, total, page, pages };
}

/** When an archived booking is deleted for good. */
export function purgeDate(archivedAt: Date): Date {
  return new Date(archivedAt.getTime() + ARCHIVE_DAYS * DAY_MS);
}

export type BulkResult = { done: number; skipped: number };

/**
 * Archives bookings, in one transaction. One that still holds a future time
 * is cancelled first, and the customer is told. Held and released times are
 * not bookings and are skipped, like ids that do not exist or are archived.
 */
export async function archiveBookings(
  ids: number[],
  staffId: number,
  db: Db = getPool(),
  now = new Date(),
): Promise<BulkResult> {
  return withTransaction(async (client) => {
    let done = 0;
    for (const id of ids) {
      const [row] = await query<{ archived: boolean }>(
        "select archived_at is not null as archived from appointments where id = $1 for update",
        [id],
        client,
      );
      let booking = await appointments.getAppointment(id, client);
      if (!row || row.archived || !booking || booking.status === "held" || booking.status === "released") continue;
      if (appointments.changeable(booking) && booking.start > now) {
        const cancelled = await ownerCancel(id, true, staffId, client, now);
        if (cancelled.ok) booking = cancelled.appointment;
      }
      await query(
        "update appointments set archived_at = $2, archived_by = $3 where id = $1",
        [id, now, staffId],
        client,
      );
      await writeAudit(client, {
        staffId,
        actor: "staff",
        entity: "appointments",
        entityId: id,
        action: "archive",
        before: booking,
      });
      done += 1;
    }
    return { done, skipped: ids.length - done };
  }, db);
}

/** Brings archived bookings back to the lists, as they were (a cancelled one stays cancelled). */
export async function restoreBookings(ids: number[], staffId: number, db: Db = getPool()): Promise<BulkResult> {
  return withTransaction(async (client) => {
    const restored = await query<{ id: number }>(
      `update appointments set archived_at = null, archived_by = null
       where id = any($1::bigint[]) and archived_at is not null returning id::int`,
      [ids],
      client,
    );
    for (const { id } of restored) {
      await writeAudit(client, { staffId, actor: "staff", entity: "appointments", entityId: id, action: "restore" });
    }
    return { done: restored.length, skipped: ids.length - restored.length };
  }, db);
}

/** Cancels bookings that still hold a time, telling each customer when `notify`. Others are skipped. */
export async function cancelBookings(
  ids: number[],
  notify: boolean,
  staffId: number,
  db: Db = getPool(),
  now = new Date(),
): Promise<BulkResult> {
  return withTransaction(async (client) => {
    let done = 0;
    for (const id of ids) {
      const booking = await appointments.getAppointment(id, client);
      if (!booking || !appointments.changeable(booking)) continue;
      const cancelled = await ownerCancel(id, notify, staffId, client, now);
      if (cancelled.ok) done += 1;
    }
    return { done, skipped: ids.length - done };
  }, db);
}

/**
 * Deletes for good the bookings archived more than ARCHIVE_DAYS ago, a batch
 * at a time. Each extension that keeps something outside the database for a
 * booking (a photo file) removes it first. Run daily by the worker.
 */
export async function purgeArchived(now: Date = new Date(), db: Db = getPool()): Promise<number> {
  const due = await query<{ id: number }>(
    `select id::int from appointments where archived_at <= $1 order by archived_at limit 500`,
    [new Date(now.getTime() - ARCHIVE_DAYS * DAY_MS)],
    db,
  );
  if (due.length === 0) return 0;
  const ids = due.map((row) => row.id);
  for (const extension of extensions()) await extension.bookingsDeleted?.(ids, db);
  return withTransaction(async (client) => {
    const deleted = await query<{ id: number }>(
      "delete from appointments where id = any($1::bigint[]) returning id::int",
      [ids],
      client,
    );
    for (const { id } of deleted) {
      await writeAudit(client, { actor: "system", entity: "appointments", entityId: id, action: "delete" });
    }
    return deleted.length;
  }, db);
}
