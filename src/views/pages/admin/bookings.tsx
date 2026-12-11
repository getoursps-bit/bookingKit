import Link from "next/link";
import { AdminNotice, Panel } from "@/views/parts/admin/parts";
import { type BulkAction, BulkForm, PickBox } from "@/views/parts/admin/BulkForm";
import { Time } from "@/views/parts/site/values";
import { getI18n } from "@/i18n/server";
import type { MessageKey } from "@/i18n/t";
import {
  ARCHIVE_DAYS,
  BOOKING_VIEWS,
  type BookingListRow,
  type BookingView,
  listBookings,
  purgeDate,
} from "@/core/booking/archive";
import { can } from "@/core/platform/staff/permissions";
import { requireStaffPage } from "@/core/platform/staff/session";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("admin.nav.bookings") };
}

const VIEW_LABEL = { upcoming: "bookings.upcoming", past: "bookings.past", archived: "bookings.archived" } as const;
const STATUSES = new Set(["pending", "confirmed", "completed", "no_show", "cancelled"]);

const toView = (value: string | undefined): BookingView => BOOKING_VIEWS.find((view) => view === value) ?? "upcoming";

function listHref(view: BookingView, page = 1): string {
  const params = new URLSearchParams();
  if (view !== "upcoming") params.set("view", view);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/admin/bookings?${search}` : "/admin/bookings";
}

const CANCEL: BulkAction = { action: "cancelMany", label: "bookings.cancel", ask: "bookings.cancelAsk", danger: true };
const ARCHIVE: BulkAction = { action: "archive", label: "bookings.archive", ask: "bookings.archiveAsk", danger: true };
const RESTORE: BulkAction = { action: "restore", label: "bookings.restore", ask: "bookings.restoreAsk" };

/** Every booking, a page at a time: what is coming, what has passed and what was deleted, with actions on many at once (R2). */
export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string; ok?: string; error?: string }>;
}) {
  const { view: rawView, page: rawPage, ...notice } = await searchParams;
  const { csrf, staff } = await requireStaffPage("bookings.view");
  const { t, locale } = await getI18n();
  const view = toView(rawView);
  const list = await listBookings({ view, page: Number(rawPage) || 1, locale });

  const actions: BulkAction[] =
    view === "archived"
      ? can(staff, "bookings.archive")
        ? [RESTORE]
        : []
      : [
          ...(view === "upcoming" && can(staff, "bookings.manage") ? [CANCEL] : []),
          ...(can(staff, "bookings.archive") ? [ARCHIVE] : []),
        ];
  const row = (booking: BookingListRow, pick: boolean) => {
    const status = STATUSES.has(booking.status) ? t(`manage.status.${booking.status}` as MessageKey) : booking.status;
    return (
      <li key={booking.id} className="flex items-start gap-3 rounded-2xl bg-paper p-3">
        {pick ? <PickBox id={booking.id} label={booking.customerName} /> : null}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-3">
            {booking.archivedAt ? (
              <Time value={booking.start} pattern="EEEEEE dd/MM/yyyy HH:mm" />
            ) : (
              <a href={`/admin/calendar?appointment=${booking.id}`} className="font-semibold underline">
                <Time value={booking.start} pattern="EEEEEE dd/MM/yyyy HH:mm" />
              </a>
            )}
            <Link href={`/admin/customers/${booking.customerId}`} className="flex-1 font-semibold">
              {booking.customerName}
            </Link>
            <span className="text-sm text-ink-muted">{status}</span>
          </span>
          {booking.services ? <span className="text-sm">{booking.services}</span> : null}
          {booking.archivedAt ? (
            <span className="text-sm text-danger">
              {t("bookings.goneOn")} <Time value={purgeDate(booking.archivedAt)} pattern="dd/MM/yyyy" />
            </span>
          ) : null}
        </span>
      </li>
    );
  };
  const rows = <ul className="flex flex-col gap-2">{list.rows.map((booking) => row(booking, actions.length > 0))}</ul>;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-extrabold">{t("admin.nav.bookings")}</h1>
      <AdminNotice {...notice} />
      <nav aria-label={t("bookings.views")}>
        <ul className="flex flex-wrap gap-1 rounded-full bg-paper p-1">
          {BOOKING_VIEWS.map((option) => (
            <li key={option}>
              <Link
                href={listHref(option)}
                aria-current={option === view ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-full px-4 text-sm font-semibold no-underline ${
                  option === view ? "bg-brand text-brand-ink" : "text-ink hover:bg-brand-soft"
                }`}
              >
                {t(VIEW_LABEL[option])}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Panel id="bookings" title={t("bookings.total", { count: list.total })}>
        {view === "archived" ? (
          <p className="mb-3 text-sm text-ink-muted">{t("bookings.archiveHelp", { days: ARCHIVE_DAYS })}</p>
        ) : null}
        {list.rows.length === 0 ? (
          <p className="text-ink-muted">{t("admin.none")}</p>
        ) : actions.length > 0 ? (
          <BulkForm endpoint="/api/admin/bookings" csrf={csrf} hidden={{ from: "list", view }} actions={actions}>
            {rows}
          </BulkForm>
        ) : (
          rows
        )}
        {list.pages > 1 ? (
          <nav aria-label={t("customers.pages")} className="mt-4 flex items-center justify-between gap-2 text-sm">
            {list.page > 1 ? (
              <Link href={listHref(view, list.page - 1)} rel="prev" className="btn btn-outline">
                {t("customers.previous")}
              </Link>
            ) : (
              <span />
            )}
            <span className="text-ink-muted">{t("customers.pageOf", { page: list.page, pages: list.pages })}</span>
            {list.page < list.pages ? (
              <Link href={listHref(view, list.page + 1)} rel="next" className="btn btn-outline">
                {t("customers.next")}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </Panel>
    </div>
  );
}
