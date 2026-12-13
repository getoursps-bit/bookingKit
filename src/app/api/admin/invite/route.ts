import type { NextRequest } from "next/server";
import { clientAddress, csrfOk, next, readForm, setCookie } from "@/core/booking/http";
import { hit } from "@/core/platform/rateLimits";
import { createSession } from "@/core/platform/staff/auth";
import { SESSION_COOKIE } from "@/core/platform/staff/cookie";
import { acceptInvite } from "@/core/platform/staff/team";

export const dynamic = "force-dynamic";

/** Accepting an invitation (R9.1): a password and a code from the authenticator app, then straight into the owner area. */
export async function POST(request: NextRequest) {
  const form = await readForm(request);
  const token = form.token ?? "";
  const page = `/admin/invite/${encodeURIComponent(token)}`;
  if (!csrfOk(request, form)) return next(request, `${page}?error=expired`, {}, 403);
  if (!(await hit(`login:address:${clientAddress(request)}`, 15, 30)))
    return next(request, `${page}?error=Locked`, {}, 429);
  const result = await acceptInvite(token, {
    password: form.password ?? "",
    code: (form.code ?? "").replace(/\D/g, ""),
    phone: form.phone ?? "",
  });
  if (!result.ok) return next(request, `${page}?error=${result.reason}`, {}, result.reason === "Gone" ? 410 : 400);
  const session = await createSession(result.staffId, request.headers.get("user-agent"));
  const response = next(request, "/admin?ok=staff.welcome");
  setCookie(request, response, SESSION_COOKIE, session.raw, session.expiresAt);
  return response;
}
