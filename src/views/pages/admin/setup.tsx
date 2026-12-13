import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { brand, startingServices } from "@/brand";
import { BRAND_MARKS } from "@/brand.schema";
import { Alert } from "@/views/parts/booking/parts";
import { SubmitButton } from "@/views/parts/booking/SubmitButton";
import { LanguageSwitch } from "@/views/parts/admin/LanguageSwitch";
import { PreviewName } from "@/views/parts/admin/PreviewName";
import { Icon } from "@/views/parts/ui/Icon";
import { getI18n } from "@/i18n/server";
import { LOCALES, mainLocale, PACKS } from "@/i18n/locales";
import { isMessageKey } from "@/i18n/keys";
import { CSRF_COOKIE } from "@/core/platform/security";
import { setupOpen } from "@/core/platform/setup";
import { COLOUR_KEYS, COLOUR_PRESETS } from "@/core/website/colours";
import { SETUP_TYPES } from "@/core/website/setup";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("setup.title") };
}

/**
 * The colour and mark show at once as they are picked, in plain CSS (works
 * without JavaScript): the picked radio button sets the brand colours of the
 * whole page and shows its mark in the preview.
 */
function liveLook(): string {
  const colours = COLOUR_KEYS.map((key) => {
    const set = COLOUR_PRESETS[key];
    return `html:root:has(input[name="colour"][value="${key}"]:checked){--color-brand:${set.brand};--color-brand-strong:${set.strong};--color-brand-deep:${set.deep};--color-brand-soft:${set.soft}}`;
  });
  const marks = BRAND_MARKS.map(
    (mark) => `html:root:has(input[name="mark"][value="${mark}"]:checked) [data-preview-mark="${mark}"]{display:grid}`,
  );
  return [...colours, ...marks].join("");
}

/**
 * The first-run setup page (D11, D12): one form for the business, its type,
 * its look and the owner's email; the owner's invitation page follows. Open
 * only while there is no staff account; afterwards the address does not exist.
 */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await setupOpen())) notFound();
  const { error } = await searchParams;
  const { t, locale } = await getI18n();
  const csrf = (await cookies()).get(CSRF_COOKIE)?.value ?? "";
  const errorKey = `setup.error.${error}`;
  const defaultType = startingServices ?? "general";

  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-8 md:py-12">
      <style>{liveLook()}</style>
      <div className="flex flex-col gap-2">
        <span aria-hidden="true" className="grid size-12 place-items-center rounded-control bg-brand text-brand-ink">
          <Icon name="settings" size={24} />
        </span>
        <h1 className="text-3xl font-bold">{t("setup.title")}</h1>
        <p className="text-ink-muted">{t("setup.intro")}</p>
      </div>
      {error && isMessageKey(errorKey) ? <Alert kind="error">{t(errorKey)}</Alert> : null}

      <form method="post" action="/api/setup" className="flex flex-col gap-5">
        <input type="hidden" name="csrf" value={csrf} />
        <input type="hidden" name="locale" value={locale} />

        <fieldset className="card flex flex-col gap-4 p-5">
          <legend className="visually-hidden">{t("setup.code")}</legend>
          <div className="field">
            <label htmlFor="code" className="field-label">
              {t("setup.code")}
            </label>
            <input
              id="code"
              name="code"
              dir="ltr"
              className="input text-center text-xl font-bold tracking-[0.2em] uppercase"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-describedby="code-help"
            />
            <p id="code-help" className="text-sm text-ink-soft">
              {t("setup.codeHelp")}
            </p>
          </div>
        </fieldset>

        <fieldset className="card flex flex-col gap-4 p-5">
          <legend className="float-start mb-1 text-lg font-bold">{t("setup.business")}</legend>
          <div className="field">
            <label htmlFor="name" className="field-label">
              {t("setup.name")}
            </label>
            <input id="name" name="name" className="input" required maxLength={80} autoComplete="organization" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="field">
              <label htmlFor="phone" className="field-label">
                {t("setup.phone")} <span className="font-normal text-ink-muted">({t("setup.optional")})</span>
              </label>
              <input id="phone" name="phone" type="tel" dir="ltr" className="input" maxLength={30} autoComplete="tel" />
            </div>
            <div className="field">
              <label htmlFor="city" className="field-label">
                {t("setup.city")} <span className="font-normal text-ink-muted">({t("setup.optional")})</span>
              </label>
              <input id="city" name="city" className="input" maxLength={60} autoComplete="address-level2" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="address" className="field-label">
              {t("setup.address")} <span className="font-normal text-ink-muted">({t("setup.optional")})</span>
            </label>
            <input id="address" name="address" className="input" maxLength={160} autoComplete="street-address" />
          </div>
        </fieldset>

        <fieldset className="card flex flex-col gap-3 p-5" aria-describedby="language-help">
          <legend className="float-start mb-1 text-lg font-bold">{t("setup.languages")}</legend>
          <p id="language-help" className="text-sm text-ink-soft">
            {t(LOCALES.length > 1 ? "setup.languagesHelp" : "setup.languageOnly")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LOCALES.map((code) => (
              <label
                key={code}
                className="flex min-h-12 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
              >
                <input type="radio" name="language" value={code} defaultChecked={code === mainLocale()} className="accent-brand" />
                <span lang={code} dir={PACKS[code].dir}>
                  {PACKS[code].name}
                </span>
                <span className="ms-auto text-xs font-bold text-ink-soft uppercase">{code}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="card flex flex-col gap-3 p-5" aria-describedby="type-help">
          <legend className="float-start mb-1 text-lg font-bold">{t("setup.type")}</legend>
          <p id="type-help" className="text-sm text-ink-soft">
            {t("setup.typeHelp")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SETUP_TYPES.map((type) => (
              <label
                key={type}
                className="flex min-h-12 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
              >
                <input type="radio" name="type" value={type} defaultChecked={type === defaultType} className="accent-brand" />
                {t(`types.${type === "general" ? "other" : type}.name`)}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="card flex flex-col gap-4 p-5">
          <legend className="float-start mb-1 text-lg font-bold">{t("setup.look")}</legend>
          {/* A preview of the header: the picked mark, the typed name and a button in the picked colour. */}
          <div aria-hidden="true" className="flex items-center justify-between gap-3 rounded-card border border-line bg-canvas p-3">
            <span className="flex min-w-0 items-center gap-2.5">
              {BRAND_MARKS.map((mark) => (
                <span
                  key={mark}
                  data-preview-mark={mark}
                  className="hidden size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand"
                >
                  <Icon name={mark} size={22} />
                </span>
              ))}
              <PreviewName fieldId="name" fallback={t("setup.name")} />
            </span>
            <span className="btn btn-primary min-h-10 shrink-0 px-4 text-sm">{t("nav.book")}</span>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="field-label mb-2">{t("setup.colour")}</legend>
            <div className="flex flex-wrap gap-2">
              {COLOUR_KEYS.map((key, index) => (
                <label
                  key={key}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-semibold has-[:checked]:border-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"
                >
                  <input type="radio" name="colour" value={key} defaultChecked={index === 0} className="visually-hidden" />
                  <span aria-hidden="true" className="size-6 rounded-full" style={{ backgroundColor: COLOUR_PRESETS[key].brand }} />
                  {t(`setup.colours.${key}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="field-label mb-2">{t("setup.mark")}</legend>
            <div className="flex flex-wrap gap-2">
              {BRAND_MARKS.map((mark) => (
                <label
                  key={mark}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-semibold has-[:checked]:border-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"
                >
                  <input type="radio" name="mark" value={mark} defaultChecked={mark === brand.mark} className="visually-hidden" />
                  <Icon name={mark} size={20} className="text-brand" />
                  {t(`setup.marks.${mark}`)}
                </label>
              ))}
            </div>
          </fieldset>
        </fieldset>

        <fieldset className="card flex flex-col gap-3 p-5">
          <legend className="float-start mb-1 text-lg font-bold">{t("setup.owner")}</legend>
          <div className="field">
            <label htmlFor="email" className="field-label">
              {t("setup.email")}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              dir="ltr"
              className="input"
              required
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              aria-describedby="owner-help"
            />
            <p id="owner-help" className="text-sm text-ink-soft">
              {t("setup.ownerHelp")}
            </p>
          </div>
        </fieldset>

        <SubmitButton className="btn btn-primary min-h-13 text-[17px] font-bold">{t("setup.submit")}</SubmitButton>
      </form>
      <LanguageSwitch locale={locale} back="/admin/setup" className="self-center text-sm font-semibold underline" />
    </main>
  );
}
