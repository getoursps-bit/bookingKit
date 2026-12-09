import { cookies } from "next/headers";
import { brand } from "@/brand";
import { Alert } from "@/views/parts/booking/parts";
import { SubmitButton } from "@/views/parts/booking/SubmitButton";
import { Icon } from "@/views/parts/ui/Icon";
import { getI18n } from "@/i18n/server";
import { isMessageKey } from "@/i18n/keys";
import { CSRF_COOKIE } from "@/core/platform/security";
import { MIN_PASSWORD_LENGTH } from "@/core/platform/staff/auth";
import { openInvite } from "@/core/platform/staff/team";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("invite.title") };
}

/** The key in groups of four, easier to type into an app by hand. */
function grouped(key: string): string {
  return key.replace(/(.{4})(?=.)/g, "$1 ");
}

/**
 * The page an invitation link opens (R9.1): who is invited and as what, the
 * authenticator key to add, then a password and the app's code. Needs no
 * login; the link itself is the proof.
 */
export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const { t } = await getI18n();
  const csrf = (await cookies()).get(CSRF_COOKIE)?.value ?? "";
  const invite = await openInvite(token);
  const errorKey = `invite.error.${error}`;

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-brand text-brand-ink">
          <Icon name={brand.mark} size={24} />
        </span>
        <h1 className="text-2xl font-extrabold">{t("invite.title")}</h1>
      </div>
      {!invite ? (
        <Alert kind="error">{t("invite.gone")}</Alert>
      ) : (
        <>
          {error ? <Alert kind="error">{isMessageKey(errorKey) ? t(errorKey) : t("admin.error.invalid")}</Alert> : null}
          <p>
            {t("invite.intro", { role: t(`staff.role.${invite.role}`) })}{" "}
            <span className="font-semibold break-all" dir="ltr">
              {invite.email}
            </span>
          </p>
          <form method="post" action="/api/admin/invite" className="card flex flex-col gap-4 p-5">
            <input type="hidden" name="csrf" value={csrf} />
            <input type="hidden" name="token" value={token} />
            <div className="flex flex-col gap-2">
              <h2 className="font-bold">{t("invite.step1")}</h2>
              <p className="text-sm text-ink-soft">{t("invite.keyHelp")}</p>
              <a href={invite.uri} className="btn btn-secondary">
                {t("invite.openApp")}
              </a>
              <p className="rounded-xl bg-paper p-3 text-center font-mono text-sm break-all" dir="ltr">
                {grouped(invite.key)}
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="font-bold">{t("invite.step2")}</h2>
              <div className="field">
                <label htmlFor="password" className="field-label">
                  {t("login.password")}
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  dir="ltr"
                  className="input"
                  aria-describedby="password-help"
                />
                <p id="password-help" className="text-sm text-ink-muted">
                  {t("login.newPasswordHelp", { min: MIN_PASSWORD_LENGTH })}
                </p>
              </div>
              <div className="field">
                <label htmlFor="code" className="field-label">
                  {t("invite.code")}
                </label>
                <input
                  id="code"
                  name="code"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  dir="ltr"
                  className="input text-center tracking-widest"
                />
              </div>
            </div>
            <SubmitButton className="btn btn-primary">{t("invite.join")}</SubmitButton>
          </form>
        </>
      )}
    </main>
  );
}
