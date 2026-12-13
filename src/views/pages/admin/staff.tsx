import { cookies } from "next/headers";
import { ActionForm, AdminNotice, Panel } from "@/views/parts/admin/parts";
import { Alert } from "@/views/parts/booking/parts";
import { Time } from "@/views/parts/site/values";
import { getI18n } from "@/i18n/server";
import type { Translate } from "@/i18n/t";
import { getConfig } from "@/core/platform/config";
import { getFeatures } from "@/core/platform/features";
import { verifySignedValue } from "@/core/platform/security";
import { INVITE_LINK_COOKIE } from "@/core/platform/staff/cookie";
import { ROLES, type Role } from "@/core/platform/staff/permissions";
import { requireStaffPage } from "@/core/platform/staff/session";
import { INVITE_DAYS, listInvites, listStaff, seatsUsed, staffSeats } from "@/core/platform/staff/team";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("admin.nav.staff") };
}

function RoleSelect({ t, id, value, label }: { t: Translate; id: string; value?: Role; label: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select id={id} name="role" defaultValue={value ?? "reception"} className="input">
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {t(`staff.role.${role}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The link of the invitation just made, for ten minutes after making it, or null. */
async function justMadeLink(): Promise<string | null> {
  const signed = (await cookies()).get(INVITE_LINK_COOKIE)?.value ?? "";
  const [link, until] = (verifySignedValue(getConfig().SESSION_SECRET, signed) ?? "").split("|");
  return link && Number(until) > Date.now() ? link : null;
}

/** R9.1, R9.4: who can sign in to the owner area, invitations, roles, signing out and removing. Owners only. */
export default async function StaffPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const notice = await searchParams;
  const { staff: me, csrf } = await requireStaffPage("staff.manage");
  const { t, locale } = await getI18n();
  const [people, invites, used] = await Promise.all([listStaff(), listInvites(), seatsUsed()]);
  const seats = staffSeats();
  const emailOn = getFeatures().emailMessages;
  const newLink = notice.ok?.startsWith("staff.invited") ? await justMadeLink() : null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-extrabold">{t("admin.nav.staff")}</h1>
      <AdminNotice {...notice} />
      {newLink ? (
        <Alert kind="ok">
          <span className="flex flex-col gap-2">
            <span>{t("staff.linkHelp", { days: INVITE_DAYS })}</span>
            <label className="visually-hidden" htmlFor="invite-link">
              {t("staff.link")}
            </label>
            <input id="invite-link" readOnly value={newLink} dir="ltr" className="input text-sm" />
          </span>
        </Alert>
      ) : null}

      <Panel id="people" title={t("staff.people")}>
        <ul className="flex flex-col gap-3">
          {people.map((person) => {
            const self = person.id === me.id;
            return (
              <li key={person.id} className="flex flex-col gap-3 rounded-2xl bg-paper p-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-semibold break-all" dir="ltr">
                    {person.email}
                  </span>
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-sm font-semibold">
                    {t(`staff.role.${person.role}`)}
                  </span>
                  {self ? <span className="text-sm text-ink-muted">{t("staff.you")}</span> : null}
                </div>
                <p className="text-sm text-ink-muted">
                  {person.lastSeenAt ? (
                    <>
                      {t("staff.lastSeen")} <Time value={person.lastSeenAt} pattern="dd/MM/yyyy" />
                    </>
                  ) : (
                    t("staff.neverSeen")
                  )}
                  {" · "}
                  {t("staff.devices", { count: person.sessions })}
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  {self ? null : (
                    <ActionForm
                      action="/api/admin/staff"
                      csrf={csrf}
                      name="role"
                      hidden={{ id: person.id }}
                      className="flex items-end gap-2"
                    >
                      <RoleSelect t={t} id={`role-${person.id}`} value={person.role} label={t("staff.roleLabel")} />
                      <button type="submit" className="btn btn-secondary">
                        {t("staff.changeRole")}
                      </button>
                    </ActionForm>
                  )}
                  {person.sessions > 0 ? (
                    <ActionForm action="/api/admin/staff" csrf={csrf} name="signOut" hidden={{ id: person.id }}>
                      <button type="submit" className="btn btn-secondary">
                        {t("staff.signOut")}
                      </button>
                    </ActionForm>
                  ) : null}
                </div>
                {getFeatures().messaging ? (
                  <ActionForm
                    action="/api/admin/staff"
                    csrf={csrf}
                    name="phone"
                    hidden={{ id: person.id }}
                    className="flex flex-wrap items-end gap-2"
                  >
                    <div className="field min-w-48 flex-1">
                      <label htmlFor={`phone-${person.id}`} className="field-label">
                        {t("staff.phone")}
                      </label>
                      <input
                        id={`phone-${person.id}`}
                        name="phone"
                        type="tel"
                        dir="ltr"
                        className="input"
                        maxLength={30}
                        defaultValue={person.phone ?? ""}
                      />
                    </div>
                    <button type="submit" className="btn btn-secondary">
                      {t("staff.savePhone")}
                    </button>
                  </ActionForm>
                ) : null}
                {self ? null : (
                  <ActionForm
                    action="/api/admin/staff"
                    csrf={csrf}
                    name="remove"
                    hidden={{ id: person.id }}
                    className="flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft p-3"
                  >
                    <label className="flex flex-1 items-start gap-2">
                      <input type="checkbox" name="confirm" required className="mt-1 size-5 accent-brand" />
                      {t("staff.removeAsk")}
                    </label>
                    <button type="submit" className="btn bg-danger text-white">
                      {t("staff.remove")}
                    </button>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel id="invite" title={t("staff.invite")}>
        <p className="mb-3 text-sm font-semibold">{t("staff.seats", { used, seats })}</p>
        {used >= seats ? (
          <p className="text-sm text-ink-muted">{t("staff.seatsFull")}</p>
        ) : (
          <ActionForm
            action="/api/admin/staff"
            csrf={csrf}
            name="invite"
            hidden={{ locale }}
            className="flex flex-col gap-3"
          >
            <p className="text-sm text-ink-muted">
              {emailOn ? t("staff.inviteHelp", { days: INVITE_DAYS }) : t("staff.inviteNoEmail")}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field">
                <span className="field-label">{t("login.email")}</span>
                <input
                  name="email"
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="input"
                />
              </label>
              <RoleSelect t={t} id="invite-role" label={t("staff.roleLabel")} />
            </div>
            <button type="submit" className="btn btn-primary self-start">
              {t("staff.sendInvite")}
            </button>
          </ActionForm>
        )}
      </Panel>

      {invites.length > 0 ? (
        <Panel id="invites" title={t("staff.waiting")}>
          <ul className="flex flex-col gap-2">
            {invites.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-paper p-3">
                <span className="flex-1 break-all font-semibold" dir="ltr">
                  {invite.email}
                </span>
                <span className="text-sm">{t(`staff.role.${invite.role}`)}</span>
                <span className="text-sm text-ink-muted">
                  {t("staff.until")} <Time value={invite.expiresAt} pattern="dd/MM/yyyy" />
                </span>
                <ActionForm action="/api/admin/staff" csrf={csrf} name="cancelInvite" hidden={{ id: invite.id }}>
                  <button type="submit" className="btn btn-secondary min-h-10 px-3 text-sm">
                    {t("staff.cancelInvite")}
                  </button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel id="roles" title={t("staff.rolesTitle")}>
        <dl className="flex flex-col gap-2 text-sm">
          {ROLES.map((role) => (
            <div key={role}>
              <dt className="font-semibold">{t(`staff.role.${role}`)}</dt>
              <dd className="text-ink-muted">{t(`staff.roleHelp.${role}`)}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
