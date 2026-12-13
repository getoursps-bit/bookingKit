import { cookies } from "next/headers";
import QRCode from "qrcode";
import { Alert } from "@/views/parts/booking/parts";
import { SubmitButton } from "@/views/parts/booking/SubmitButton";
import { getI18n } from "@/i18n/server";
import { isMessageKey } from "@/i18n/keys";
import { getFeatures } from "@/core/platform/features";
import { CSRF_COOKIE } from "@/core/platform/security";
import { MIN_PASSWORD_LENGTH } from "@/core/platform/staff/auth";
import { openInvite } from "@/core/platform/staff/team";
import { BrandMark } from "@/views/parts/ui/BrandMark";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("invite.title") };
}

/** The key in groups of four, easier to type into an app by hand. */
function grouped(key: string): string {
  return key.replace(/(.{4})(?=.)/g, "$1 ");
}

/** The authenticator link as a QR code, an SVG data address (the page needs no script for it). */
async function qrImage(uri: string): Promise<string> {
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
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
  const qr = invite ? await qrImage(invite.uri) : null;

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10 md:max-w-3xl"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-control bg-brand text-brand-ink">
          <BrandMark size={24} />
        </span>
        <h1 className="text-2xl font-extrabold md:text-3xl">{t("invite.title")}</h1>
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
          {/* Phones: one column. Wide screens: the app key with its QR code beside the password and code. */}
          <form method="post" action="/api/admin/invite" className="card grid gap-6 p-5 md:grid-cols-2 md:gap-8 md:p-8">
            <input type="hidden" name="csrf" value={csrf} />
            <input type="hidden" name="token" value={token} />
            <div className="flex flex-col gap-3">
              <h2 className="font-bold">{t("invite.step1")}</h2>
              <p className="text-sm text-ink-soft">{t("invite.keyHelp")}</p>
              {qr ? (
                <figure className="flex flex-col items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a generated data address, nothing to optimise */}
                  <img
                    src={qr}
                    alt={t("invite.qrAlt")}
                    width={200}
                    height={200}
                    className="size-50 rounded-control border border-line bg-white p-2"
                  />
                  <figcaption className="text-sm font-semibold">{t("invite.scan")}</figcaption>
                </figure>
              ) : null}
              <a href={invite.uri} className="btn btn-secondary md:hidden">
                {t("invite.openApp")}
              </a>
              <p className="text-sm text-ink-soft">{t("invite.orKey")}</p>
              <p className="rounded-control bg-paper p-3 text-center font-mono text-sm break-all" dir="ltr">
                {grouped(invite.key)}
              </p>
            </div>
            <div className="flex flex-col gap-4 md:border-s md:border-line md:ps-8">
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
                  className="input text-center text-xl tracking-[0.4em]"
                />
              </div>
              {getFeatures().messaging ? (
                <div className="field">
                  <label htmlFor="phone" className="field-label">
                    {t("invite.phone")} <span className="font-normal text-ink-muted">({t("setup.optional")})</span>
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    dir="ltr"
                    className="input"
                    maxLength={30}
                    autoComplete="tel"
                    aria-describedby="phone-help"
                  />
                  <p id="phone-help" className="text-sm text-ink-muted">
                    {t("invite.phoneHelp")}
                  </p>
                </div>
              ) : null}
              <SubmitButton className="btn btn-primary mt-auto min-h-12">{t("invite.join")}</SubmitButton>
            </div>
          </form>
        </>
      )}
    </main>
  );
}
