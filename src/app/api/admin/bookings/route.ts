import { NextResponse, type NextRequest } from "next/server";
import { getLocale } from "@/i18n/server";
import { bookingsBetween } from "@/core/booking/owner-data";
import { ownerCancel, ownerExtend, ownerMove, ownerSetStatus } from "@/core/booking/owner";
import { ownerCreateBooking } from "@/core/booking/service";
import { normalizePhone } from "@/core/platform/links";
import { adminData, adminRequest, backTo } from "@/core/platform/staff/http";
import { archiveBookings, cancelBookings, restoreBookings } from "@/core/booking/archive";
import { pickedIds } from "@/core/platform/bulk";

/** Where a form came from, so the answer goes back there: the bookings list (with its view) or the calendar. */
function backPath(form: Record<string, string>): string {
  const view = form.view === "past" || form.view === "archived" ? form.view : "upcoming";
  return form.from === "list" ? `/admin/bookings?view=${view}` : "/admin/calendar";
}

export const dynamic = "force-dynamic";

/** `GET ?start&end` (ISO): the calendar's bookings. */
export async function GET(request: NextRequest) {
  const req = await adminData(request, "bookings.view");
  if (!req.ok) return req.response;
  const start = new Date(request.nextUrl.searchParams.get("start") ?? "");
  const end = new Date(request.nextUrl.searchParams.get("end") ?? "");
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end.getTime() - start.getTime() > 45 * 86_400_000
  ) {
    return NextResponse.json({ error: "BadRange" }, { status: 400 });
  }
  const bookings = await bookingsBetween(start, end, { locale: await getLocale() });
  return NextResponse.json(bookings, { headers: { "Cache-Control": "no-store" } });
}

/**
 * Owner booking actions: create, move, extend, cancel, completed / no-show;
 * and, for one or many (`pick.<id>` or `ids`): cancel, archive, restore (R2).
 */
export async function POST(request: NextRequest) {
  const req = await adminRequest(request, (action) =>
    action === "archive" || action === "restore" ? "bookings.archive" : "bookings.manage",
  );
  if (!req.ok) return req.response;
  const { form, staff } = req;
  const id = Number(form.id);
  const back = backPath(form);
  let result: { ok: true } | { ok: false; reason: string };

  if (form.action === "archive" || form.action === "restore" || form.action === "cancelMany") {
    const ids = pickedIds(form);
    if (ids.length === 0) return backTo(request, back, { error: "nothingPicked" });
    if (form.action === "archive") await archiveBookings(ids, staff.id);
    else if (form.action === "restore") await restoreBookings(ids, staff.id);
    else await cancelBookings(ids, form.notify !== "false", staff.id);
    return backTo(request, back, {
      ok: form.action === "archive" ? "bulk.archived" : form.action === "restore" ? "bulk.restored" : "bulk.cancelled",
    });
  }

  switch (form.action) {
    case "create": {
      const phone = normalizePhone(form.phone ?? "");
      const start = new Date(form.start ?? "");
      const serviceIds = (form.services ?? "")
        .split(",")
        .filter((value) => /^\d+$/.test(value))
        .map(Number);
      if (!phone || !form.name?.trim() || Number.isNaN(start.getTime()) || serviceIds.length === 0) {
        return backTo(request, back, { error: "invalid" });
      }
      result = await ownerCreateBooking(
        {
          start,
          customer: { name: form.name.trim(), phone },
          lines: serviceIds.map((serviceId) => ({ serviceId })),
          notes: form.notes?.trim() || null,
          notifyCustomer: form.notify === "true" || form.notify === "on",
        },
        staff.id,
      );
      break;
    }
    case "move": {
      const start = new Date(form.start ?? "");
      if (Number.isNaN(start.getTime())) return backTo(request, back, { error: "invalid" });
      result = await ownerMove(id, start, staff.id);
      break;
    }
    case "extend":
      result = await ownerExtend(id, Math.max(-240, Math.min(240, Number(form.minutes) || 15)), staff.id);
      break;
    case "cancel":
      result = await ownerCancel(id, form.notify !== "false", staff.id);
      break;
    case "completed":
    case "no_show":
      result = await ownerSetStatus(id, form.action, staff.id);
      break;
    default:
      return backTo(request, back, { error: "invalid" });
  }
  if (!result.ok) return backTo(request, back, { error: result.reason }, 409);
  return backTo(request, back, { ok: "saved" });
}
