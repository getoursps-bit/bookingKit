import { extensions } from "@/extension/registry";

// R9.2: what each role may do. A fixed list in the code, so it is tested and
// a client cannot widen it from the database. Every owner page, owner API
// action and extension action asks `can()` on the server; the menu only hides
// what a role cannot use.

export const ROLES = ["owner", "manager", "reception", "viewer"] as const;
export type Role = (typeof ROLES)[number];

/** The roles an owner can hand out, besides owner itself. Owner always has every permission. */
export type GrantedRole = Exclude<Role, "owner">;

const CORE = {
  /** Today page, calendar, the owner's messages. */
  "bookings.view": ["manager", "reception", "viewer"],
  /** Make, move, extend, cancel and mark bookings; mark messages read; answer bookings that wait. */
  "bookings.manage": ["manager", "reception"],
  /** Delete bookings (archive them for 30 days) and restore them, one or many. */
  "bookings.archive": ["manager"],
  "customers.view": ["manager", "reception", "viewer"],
  /** A customer's notes. */
  "customers.edit": ["manager", "reception"],
  /** Merge two customers, export or erase a customer's data. */
  "customers.data": ["manager"],
  /** Services, products, gallery, profile and message wording. */
  "content.edit": ["manager"],
  /** Opening hours and days off, including deleting days off. */
  "hours.edit": ["manager"],
  "stats.view": ["manager", "viewer"],
  /** Settings and the owner devices that get alerts. */
  "settings.edit": ["manager"],
  /** Invite, change roles, sign people out, remove them. */
  "staff.manage": [],
} as const satisfies Record<string, readonly GrantedRole[]>;

export type CorePermission = keyof typeof CORE;
/** A core permission, or one an extension declares (`<extension id>.<name>`). */
export type Permission = CorePermission | (string & {});

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Every permission there is, the core's and those of the extensions that are on, with the roles that have it. */
export function allPermissions(): Map<string, readonly Role[]> {
  const all = new Map<string, readonly Role[]>();
  for (const [name, roles] of Object.entries(CORE)) all.set(name, ["owner", ...roles]);
  for (const extension of extensions()) {
    for (const [name, roles] of Object.entries(extension.permissions ?? {})) {
      all.set(name, ["owner", ...roles]);
    }
  }
  return all;
}

/** True when the role has the permission. An unknown permission is refused, except for the owner. */
export function roleCan(role: Role, permission: Permission): boolean {
  if (role === "owner") return true;
  return allPermissions().get(permission)?.includes(role) ?? false;
}

/** True when the staff member may do this. Checked on the server for every owner page and action. */
export function can(staff: { role: Role }, permission: Permission): boolean {
  return roleCan(staff.role, permission);
}

/** Everything the role may do, for the menu and the staff page. */
export function permissionsOf(role: Role): string[] {
  return [...allPermissions()].filter(([, roles]) => roles.includes(role)).map(([name]) => name);
}
