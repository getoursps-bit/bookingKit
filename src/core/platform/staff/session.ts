import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CSRF_COOKIE } from "../security";
import { resolveSession, SESSION_COOKIE, type Staff } from "./auth";
import { can, type Permission } from "./permissions";

/**
 * For admin pages: the signed-in staff member and the CSRF token, or a
 * redirect to the login. With a permission, someone without it is sent to the
 * today page with a notice, even when they typed the address themselves.
 */
export async function requireStaffPage(permission?: Permission): Promise<{ staff: Staff; csrf: string }> {
  const jar = await cookies();
  const staff = await resolveSession(jar.get(SESSION_COOKIE)?.value);
  if (!staff) redirect("/admin/login");
  if (permission && !can(staff, permission)) redirect("/admin?error=forbidden");
  return { staff, csrf: jar.get(CSRF_COOKIE)?.value ?? "" };
}
