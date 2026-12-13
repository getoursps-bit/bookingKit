import type { NextRequest } from "next/server";
import { setCookie } from "@/core/booking/http";
import { getConfig } from "@/core/platform/config";
import { signValue } from "@/core/platform/security";
import { normalizePhone } from "@/core/platform/links";
import { revokeSession, SESSION_COOKIE, setStaffPhone } from "@/core/platform/staff/auth";
import { INVITE_LINK_COOKIE } from "@/core/platform/staff/cookie";
import { adminRequest, backTo } from "@/core/platform/staff/http";
import { cancelInvite, changeRole, createInvite, removeStaff, signOutEverywhere } from "@/core/platform/staff/team";
import { toLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

const LINK_MS = 10 * 60_000;

/** The owner's staff actions (R9.1, R9.4): invite, withdraw an invitation, change a role, sign out everywhere, remove. */
export async function POST(request: NextRequest) {
  const req = await adminRequest(request, "staff.manage");
  if (!req.ok) return req.response;
  const { form, staff } = req;
  const back = "/admin/staff";
  const id = Number(form.id);

  switch (form.action) {
    case "invite": {
      const result = await createInvite({
        email: form.email ?? "",
        role: form.role ?? "",
        invitedBy: staff.id,
        locale: toLocale(form.locale),
      });
      if (!result.ok) return backTo(request, back, { error: result.reason });
      const response = backTo(request, back, { ok: result.emailed ? "staff.invited" : "staff.invitedNoEmail" });
      const expires = new Date(Date.now() + LINK_MS);
      setCookie(
        request,
        response,
        INVITE_LINK_COOKIE,
        signValue(getConfig().SESSION_SECRET, `${result.link}|${expires.getTime()}`),
        expires,
      );
      return response;
    }
    case "cancelInvite":
      if (!Number.isInteger(id) || !(await cancelInvite(id, staff.id)))
        return backTo(request, back, { error: "NotFound" });
      return backTo(request, back, { ok: "staff.inviteCancelled" });
    case "role": {
      const result = Number.isInteger(id)
        ? await changeRole(id, form.role ?? "", staff.id)
        : ({ ok: false, reason: "NotFound" } as const);
      if (!result.ok) return backTo(request, back, { error: result.reason }, 409);
      return backTo(request, back, { ok: "staff.roleChanged" });
    }
    case "signOut": {
      const result = Number.isInteger(id)
        ? await signOutEverywhere(id, staff.id)
        : ({ ok: false, reason: "NotFound" } as const);
      if (!result.ok) return backTo(request, back, { error: result.reason }, 409);
      if (id === staff.id) {
        // Their own devices, this one too: back to the login.
        await revokeSession(request.cookies.get(SESSION_COOKIE)?.value);
        const response = backTo(request, "/admin/login", { ok: "out" });
        response.cookies.delete(SESSION_COOKIE);
        return response;
      }
      return backTo(request, back, { ok: "staff.signedOut" });
    }
    case "remove": {
      if (form.confirm !== "on") return backTo(request, back, { error: "invalid" });
      const result = Number.isInteger(id)
        ? await removeStaff(id, staff.id)
        : ({ ok: false, reason: "NotFound" } as const);
      if (!result.ok) return backTo(request, back, { error: result.reason }, 409);
      return backTo(request, back, { ok: "staff.removed" });
    }
    case "phone": {
      // A WhatsApp number for the login code (D17); empty clears it.
      const raw = (form.phone ?? "").trim();
      const phone = raw ? normalizePhone(raw) : null;
      if ((raw && !phone) || !Number.isInteger(id)) return backTo(request, back, { error: "invalid" });
      if (!(await setStaffPhone(id, phone, staff.id))) return backTo(request, back, { error: "NotFound" });
      return backTo(request, back, { ok: "staff.phoneSaved" });
    }
    default:
      return backTo(request, back, { error: "invalid" });
  }
}
