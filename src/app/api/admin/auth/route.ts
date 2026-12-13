import type { NextRequest } from "next/server";
import { clientAddress, csrfOk, next, readForm, setCookie } from "@/core/booking/http";
import { toLocale } from "@/i18n/locales";
import { getConfig } from "@/core/platform/config";
import { hit } from "@/core/platform/rateLimits";
import { signValue, verifySignedValue } from "@/core/platform/security";
import {
  checkEmailCode,
  checkPassword,
  checkSecondCode,
  checkTotp,
  createSession,
  EMAIL_CODE_TTL_MIN,
  EMAIL_PENDING_COOKIE,
  PENDING_COOKIE,
  RESET_CODE_TTL_MIN,
  RESET_PENDING_COOKIE,
  resetPassword,
  revokeSession,
  sendEmailCode,
  sendResetCode,
  sendSecondCode,
  SESSION_COOKIE,
} from "@/core/platform/staff/auth";

export const dynamic = "force-dynamic";

const PENDING_MS = 5 * 60_000;

/** Login, either password then app code or a code by email; a new password by an emailed code; and logout. */
export async function POST(request: NextRequest) {
  const form = await readForm(request);
  if (!csrfOk(request, form)) return next(request, "/admin/login?error=expired", {}, 403);
  const secret = getConfig().SESSION_SECRET;

  if (form.action === "logout") {
    await revokeSession(request.cookies.get(SESSION_COOKIE)?.value);
    const response = next(request, "/admin/login?ok=out");
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  if (!(await hit(`login:address:${clientAddress(request)}`, 15, 30))) {
    return next(request, "/admin/login?error=Locked", {}, 429);
  }

  if (form.action === "password") {
    const result = await checkPassword(form.email ?? "", form.password ?? "");
    if (!result.ok) return next(request, `/admin/login?error=${result.reason}`, {}, 401);
    const response = next(request, "/admin/login?step=code");
    const expires = new Date(Date.now() + PENDING_MS);
    setCookie(request, response, PENDING_COOKIE, signValue(secret, `${result.staffId}:${expires.getTime()}`), expires);
    return response;
  }

  if (form.action === "emailSend") {
    const address = (form.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(address)) return next(request, "/admin/login?step=email&error=Wrong", {}, 400);
    const sent = await sendEmailCode(address, toLocale(form.locale));
    if (!sent.ok)
      return next(request, `/admin/login?step=email&error=${sent.reason}`, {}, sent.reason === "Locked" ? 429 : 502);
    // The address rides in a signed cookie, so the code step needs only the code.
    const expires = new Date(Date.now() + EMAIL_CODE_TTL_MIN * 60_000);
    const value = `${Buffer.from(address).toString("base64url")}:${expires.getTime()}`;
    const response = next(request, "/admin/login?step=emailcode&ok=sent");
    setCookie(request, response, EMAIL_PENDING_COOKIE, signValue(secret, value), expires);
    return response;
  }

  if (form.action === "resetSend") {
    const address = (form.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(address)) return next(request, "/admin/login?step=reset&error=Wrong", {}, 400);
    const sent = await sendResetCode(address, toLocale(form.locale));
    if (!sent.ok) {
      const error = sent.reason === "Locked" ? "Locked" : "ResetEmailFailed";
      return next(request, `/admin/login?step=reset&error=${error}`, {}, sent.reason === "Locked" ? 429 : 502);
    }
    // As with the login code, the address rides in a signed cookie.
    const expires = new Date(Date.now() + RESET_CODE_TTL_MIN * 60_000);
    const value = `${Buffer.from(address).toString("base64url")}:${expires.getTime()}`;
    const response = next(request, "/admin/login?step=resetcode&ok=sent");
    setCookie(request, response, RESET_PENDING_COOKIE, signValue(secret, value), expires);
    return response;
  }

  if (form.action === "resetSet") {
    const pending = verifySignedValue(secret, request.cookies.get(RESET_PENDING_COOKIE)?.value ?? "");
    const [encoded, expiresText] = (pending ?? "").split(":");
    if (!encoded || !expiresText || Number(expiresText) < Date.now()) {
      return next(request, "/admin/login?step=reset&error=expired", {}, 401);
    }
    const address = Buffer.from(encoded, "base64url").toString();
    const result = await resetPassword(address, (form.code ?? "").replace(/\D/g, ""), form.password ?? "");
    if (!result.ok) return next(request, `/admin/login?step=resetcode&error=${result.reason}`, {}, 400);
    // Every session ended with the reset, this one too: log in again with the new password.
    const response = next(request, "/admin/login?ok=reset");
    response.cookies.delete(RESET_PENDING_COOKIE);
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  if (form.action === "emailCode") {
    const pending = verifySignedValue(secret, request.cookies.get(EMAIL_PENDING_COOKIE)?.value ?? "");
    const [encoded, expiresText] = (pending ?? "").split(":");
    if (!encoded || !expiresText || Number(expiresText) < Date.now()) {
      return next(request, "/admin/login?step=email&error=expired", {}, 401);
    }
    const address = Buffer.from(encoded, "base64url").toString();
    const staffId = await checkEmailCode(address, (form.code ?? "").replace(/\D/g, ""));
    if (!staffId) return next(request, "/admin/login?step=emailcode&error=Code", {}, 401);
    const session = await createSession(staffId, request.headers.get("user-agent"));
    const response = next(request, "/admin");
    response.cookies.delete(EMAIL_PENDING_COOKIE);
    setCookie(request, response, SESSION_COOKIE, session.raw, session.expiresAt);
    return response;
  }

  // After the password: the app's code is the default; the person may ask for
  // the code by email or WhatsApp instead (D17), and the same box takes either.
  if (form.action === "codeSend") {
    const pending = verifySignedValue(secret, request.cookies.get(PENDING_COOKIE)?.value ?? "");
    const [staffId, expiresMs] = (pending ?? "").split(":").map(Number);
    if (!staffId || !expiresMs || expiresMs < Date.now()) return next(request, "/admin/login?error=expired", {}, 401);
    const channel = form.channel === "messaging" ? "messaging" : "email";
    const sent = await sendSecondCode(staffId, channel, toLocale(form.locale));
    if (!sent.ok) return next(request, `/admin/login?step=code&error=${sent.reason}`, {}, sent.reason === "Locked" ? 429 : 502);
    // The step stays open as long as the code that was just sent.
    const response = next(request, `/admin/login?step=code&sent=${channel}`);
    const expires = new Date(Date.now() + EMAIL_CODE_TTL_MIN * 60_000);
    setCookie(request, response, PENDING_COOKIE, signValue(secret, `${staffId}:${expires.getTime()}`), expires);
    return response;
  }

  if (form.action === "code") {
    const pending = verifySignedValue(secret, request.cookies.get(PENDING_COOKIE)?.value ?? "");
    const [staffId, expiresMs] = (pending ?? "").split(":").map(Number);
    if (!staffId || !expiresMs || expiresMs < Date.now()) return next(request, "/admin/login?error=expired", {}, 401);
    const code = (form.code ?? "").replace(/\D/g, "");
    if (!(await checkTotp(staffId, code)) && !(await checkSecondCode(staffId, code))) {
      return next(request, "/admin/login?step=code&error=Code", {}, 401);
    }
    const session = await createSession(staffId, request.headers.get("user-agent"));
    const response = next(request, "/admin");
    response.cookies.delete(PENDING_COOKIE);
    setCookie(request, response, SESSION_COOKIE, session.raw, session.expiresAt);
    return response;
  }
  return next(request, "/admin/login", {}, 400);
}
