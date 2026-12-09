import type { NextRequest } from "next/server";
import { Notify } from "@/core/platform/notify";
import { removeOwnerDevice } from "@/core/platform/ownerDevices";
import { adminRequest, backTo } from "@/core/platform/staff/http";

export const dynamic = "force-dynamic";

/** Sends a test alert to every owner device, or removes one device. */
export async function POST(request: NextRequest) {
  const req = await adminRequest(request, (action) => (action === "remove" ? "settings.edit" : "bookings.view"));
  if (!req.ok) return req.response;
  if (req.form.action === "test") {
    await Notify.queue([{ kind: "owner_alert", templateKey: "owner_alert", staffId: req.staff.id, data: { type: "test" } }]);
    return backTo(request, "/admin", { ok: "today.testSent" });
  }
  if (req.form.action === "remove" && /^\d+$/.test(req.form.id ?? "")) {
    await removeOwnerDevice(Number(req.form.id));
  }
  return backTo(request, "/admin", { ok: "saved" });
}
