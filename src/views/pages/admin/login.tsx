import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Alert } from "@/views/parts/booking/parts";
import { SubmitButton } from "@/views/parts/booking/SubmitButton";
import { LanguageSwitch } from "@/views/parts/admin/LanguageSwitch";
import { getI18n } from "@/i18n/server";
import type { Translate } from "@/i18n/t";
import { isMessageKey } from "@/i18n/keys";
import { getFeatures } from "@/core/platform/features";
import { getConfig } from "@/core/platform/config";
import { CSRF_COOKIE, verifySignedValue } from "@/core/platform/security";
import { setupOpen } from "@/core/platform/setup";
import { BrandMark } from "@/views/parts/ui/BrandMark";
import {
  EMAIL_CODE_TTL_MIN,
  EMAIL_PENDING_COOKIE,
  MIN_PASSWORD_LENGTH,
  PENDING_COOKIE,
  RESET_CODE_TTL_MIN,
  RESET_PENDING_COOKIE,
  resolveSession,
  secondStepChannels,
  type SecondChannel,
  SESSION_COOKIE,
} from "@/core/platform/staff/auth";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("login.submit") };
}

function notice(t: Translate, prefix: "login.error" | "login.ok", key: string | undefined): string | null {
  const full = `${prefix}.${key}`;
  return key && isMessageKey(full) ? t(full) : null;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; error?: string; ok?: string; sent?: string }>;
}) {
  const search = await searchParams;
  const { t, locale, lp } = await getI18n();
  const jar = await cookies();
  if (await resolveSession(jar.get(SESSION_COOKIE)?.value)) redirect("/admin");
  // Until a new site has been set up, its first stop is the setup page.
  if (await setupOpen()) redirect("/admin/setup");
  const csrf = jar.get(CSRF_COOKIE)?.value ?? "";
  // Two ways in: password then app code (the default), or a code by email
  // when email is set up. A forgotten password is replaced with another
  // emailed code, so that too needs email.
  const emailOn = getFeatures().emailMessages;
  const step =
    search.step === "code" && jar.has(PENDING_COOKIE)
      ? "code"
      : search.step === "emailcode" && emailOn && jar.has(EMAIL_PENDING_COOKIE)
        ? "emailcode"
        : search.step === "email" && emailOn
          ? "email"
          : search.step === "resetcode" && emailOn && jar.has(RESET_PENDING_COOKIE)
            ? "resetcode"
            : search.step === "reset" && emailOn
              ? "reset"
              : "password";
  const codeStep = step === "code" || step === "emailcode";
  // After the password the app's code is asked for; the code can also be sent
  // by email or WhatsApp, where those work for this account (D17).
  let channels: SecondChannel[] = [];
  if (step === "code") {
    const pending = verifySignedValue(getConfig().SESSION_SECRET, jar.get(PENDING_COOKIE)?.value ?? "");
    const staffId = Number((pending ?? "").split(":")[0]);
    if (staffId) channels = await secondStepChannels(staffId);
  }
  const sent = step === "code" && (search.sent === "email" || search.sent === "messaging") ? search.sent : null;
  const error = notice(t, "login.error", search.error);
  const ok = sent
    ? t(sent === "email" ? "login.sentEmail" : "login.sentWhatsapp", { minutes: EMAIL_CODE_TTL_MIN })
    : search.ok === "sent" && (step === "emailcode" || step === "resetcode")
      ? t("login.emailSent", { minutes: step === "emailcode" ? EMAIL_CODE_TTL_MIN : RESET_CODE_TTL_MIN })
      : notice(t, "login.ok", search.ok);
  const title = {
    password: t("login.title"),
    code: sent ? t("login.codeSentTitle") : t("login.codeTitle"),
    email: t("login.emailTitle"),
    emailcode: t("login.emailCodeTitle"),
    reset: t("login.resetTitle"),
    resetcode: t("login.resetCodeTitle"),
  }[step];

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-brand text-brand-ink">
          <BrandMark size={24} />
        </span>
        <h1 className="text-2xl font-extrabold">{title}</h1>
      </div>
      {error ? <Alert kind="error">{error}</Alert> : null}
      {ok ? <Alert kind="ok">{ok}</Alert> : null}
      <form method="post" action="/api/admin/auth" className="card flex flex-col gap-4 p-5">
        <input type="hidden" name="csrf" value={csrf} />
        {step === "email" || step === "reset" ? (
          <>
            <input type="hidden" name="action" value={step === "reset" ? "resetSend" : "emailSend"} />
            <input type="hidden" name="locale" value={locale} />
            <p className="text-sm text-ink-soft">{step === "reset" ? t("login.resetHelp") : t("login.emailHelp")}</p>
            <div className="field">
              <label htmlFor="email" className="field-label">
                {t("login.email")}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                dir="ltr"
                className="input"
                required
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <SubmitButton className="btn btn-primary">{t("login.sendCode")}</SubmitButton>
          </>
        ) : step === "resetcode" ? (
          <>
            <input type="hidden" name="action" value="resetSet" />
            <div className="field">
              <label htmlFor="code" className="field-label">
                {t("login.code")}
              </label>
              <input
                id="code"
                name="code"
                dir="ltr"
                className="input text-center text-2xl font-bold tracking-[0.4em]"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
              />
            </div>
            <div className="field">
              <label htmlFor="password" className="field-label">
                {t("login.newPassword")}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                dir="ltr"
                className="input"
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                aria-describedby="password-help"
              />
              <p id="password-help" className="text-sm text-ink-soft">
                {t("login.newPasswordHelp", { min: MIN_PASSWORD_LENGTH })}
              </p>
            </div>
            <SubmitButton className="btn btn-primary">{t("login.savePassword")}</SubmitButton>
          </>
        ) : codeStep ? (
          <>
            <input type="hidden" name="action" value={step === "emailcode" ? "emailCode" : "code"} />
            <div className="field">
              <label htmlFor="code" className="field-label">
                {t("login.code")}
              </label>
              <input
                id="code"
                name="code"
                dir="ltr"
                className="input text-center text-2xl font-bold tracking-[0.4em]"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
              />
            </div>
            <SubmitButton className="btn btn-primary">{t("login.submit")}</SubmitButton>
          </>
        ) : (
          <>
            <input type="hidden" name="action" value="password" />
            <div className="field">
              <label htmlFor="email" className="field-label">
                {t("login.email")}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                dir="ltr"
                className="input"
                required
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label htmlFor="password" className="field-label">
                {t("login.password")}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                dir="ltr"
                className="input"
                required
                autoComplete="current-password"
              />
            </div>
            <SubmitButton className="btn btn-primary">{t("login.next")}</SubmitButton>
          </>
        )}
      </form>
      {channels.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-center text-sm text-ink-soft">{t(sent ? "login.sendAgain" : "login.otherWays")}</p>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {channels.map((channel) => (
              <form key={channel} method="post" action="/api/admin/auth" className="flex">
                <input type="hidden" name="csrf" value={csrf} />
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="action" value="codeSend" />
                <input type="hidden" name="channel" value={channel} />
                <SubmitButton className="btn btn-secondary min-h-12 flex-1">
                  {t(channel === "email" ? "login.byEmail" : "login.byWhatsapp")}
                </SubmitButton>
              </form>
            ))}
          </div>
        </div>
      ) : null}
      {step === "emailcode" || step === "resetcode" ? (
        <a
          href={step === "resetcode" ? "/admin/login?step=reset" : "/admin/login?step=email"}
          className="self-center text-sm font-semibold underline"
        >
          {t("login.resend")}
        </a>
      ) : null}
      {emailOn && step === "password" ? (
        <a href="/admin/login?step=reset" className="self-center text-sm font-semibold underline">
          {t("login.forgot")}
        </a>
      ) : null}
      {emailOn && step !== "code" ? (
        <a
          href={step === "password" ? "/admin/login?step=email" : "/admin/login"}
          className="btn btn-secondary min-h-12"
        >
          {step === "password" ? t("login.emailOption") : t("login.passwordOption")}
        </a>
      ) : null}
      <LanguageSwitch
        locale={locale}
        back={step === "password" ? "/admin/login" : `/admin/login?step=${step}`}
        className="self-center text-sm font-semibold underline"
      />
      <a href={lp("/")} className="self-center text-sm font-semibold underline">
        {t("login.home")}
      </a>
    </main>
  );
}
