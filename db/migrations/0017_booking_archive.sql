-- R2: the owner deletes bookings, one or many. A deleted booking is first
-- archived: hidden from the calendar, the lists and the statistics, and
-- restorable for 30 days. The worker then deletes it for good (decided
-- 2026-12-11). A booking that still holds a future time is cancelled before
-- it is archived, so the customer is told and the time is freed the normal way.
alter table appointments
  add column archived_at timestamptz,
  add column archived_by bigint references staff (id) on delete set null;

create index appointments_archived on appointments (archived_at) where archived_at is not null;
