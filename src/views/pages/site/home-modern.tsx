import Link from "next/link";
import { InstallButton } from "@/views/parts/site/InstallButton";
import { contactButtons } from "@/views/parts/site/ContactButtons";
import { HoursTable } from "@/views/parts/site/HoursTable";
import { closestText, freeTimes, freeTitle, openStatus } from "@/views/parts/site/freeTimes";
import { Duration, Price } from "@/views/parts/site/values";
import { Icon, type IconName } from "@/views/parts/ui/Icon";
import { pick } from "@/i18n/content";
import { formatPrice } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { isolate } from "@/i18n/t";
import { weekdayOf } from "@/core/booking/slots";
import { listServices } from "@/core/booking/catalog";
import { getConfig } from "@/core/platform/config";
import { whatsappLink } from "@/core/platform/links";
import { getStorage } from "@/core/platform/storage";
import { formatLocal, localDateOf } from "@/core/platform/time";
import { listGallery, listProducts } from "@/core/website/content";
import { jsonLdString, localBusinessJsonLd } from "@/core/website/seo";
import { getSiteData } from "@/core/website/site";
import { BrandMark } from "@/views/parts/ui/BrandMark";

// The home page in the modern layout (`theme.style: "modern"`): straight
// lines and plain cards that suit any business. The name and tagline with the
// next free times beside them, three short promises, the services as a list,
// the photos and products in even grids, then the hours and the contact card.

const PROMISES: { icon: IconName; key: "anytime" | "reminder" | "change" }[] = [
  { icon: "calendar", key: "anytime" },
  { icon: "bell", key: "reminder" },
  { icon: "check", key: "change" },
];

function SectionHead({ id, title, intro, more }: { id: string; title: string; intro?: string; more?: { href: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-2xl font-bold md:text-4xl">
          {title}
        </h2>
        {intro ? <p className="text-[15px] text-ink-muted md:text-base">{intro}</p> : null}
      </div>
      {more ? (
        <Link href={more.href} className="flex items-center gap-1 text-[15px] font-bold">
          {more.label}
          <Icon name="arrow" size={16} className="ltr:rotate-180" />
        </Link>
      ) : null}
    </div>
  );
}

export default async function ModernHome() {
  const { t, locale, lp } = await getI18n();
  const { profile, hours, settings } = await getSiteData();
  const now = new Date();
  const today = localDateOf(now);
  const [services, gallery, products, free] = await Promise.all([
    listServices({ activeOnly: true }),
    listGallery(),
    listProducts({ activeOnly: true }),
    freeTimes(today),
  ]);
  const storage = getStorage();
  const jsonLd = localBusinessJsonLd(profile, hours, getConfig().APP_BASE_URL);
  const coverUrl = profile.coverKey ? storage.publicUrl(profile.coverKey) || null : null;
  const status = openStatus(t, hours, now);
  const name = pick(locale, profile, "name");
  const tagline = pick(locale, profile, "tagline") ?? t("modern.tagline");
  const eyebrow = profile.city ? `${t("modern.eyebrow")} · ${profile.city}` : t("modern.eyebrow");
  const chat = whatsappLink(settings["whatsapp.chatNumber"]);
  const visitButtons = contactButtons(t, profile, settings["whatsapp.chatNumber"]).filter((button) =>
    ["waze", "call", "whatsapp"].includes(button.key),
  );
  const [closest, ...laterSlots] = free?.slots ?? [];
  const bookAt = (start: Date) => `/go/book?at=${encodeURIComponent(start.toISOString())}`;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />

      {/* Hero: the words, then the booking card; side by side on wide screens. A cover photo, when there is one, sits under them. */}
      <section aria-labelledby="hero-title" className="flex flex-col gap-6 pt-2 pb-10 md:pt-10 md:pb-16">
        <div className="flex flex-col gap-6 md:grid md:grid-cols-[1.1fr_1fr] md:items-center md:gap-12">
          <div className="flex flex-col gap-4 md:gap-5">
            <p className="w-fit rounded-control border border-line bg-surface px-3 py-1 text-sm font-semibold text-brand">
              {eyebrow}
            </p>
            <h1 id="hero-title" className="text-[40px] leading-[1.05] font-bold md:text-[64px]">
              {name}
            </h1>
            <p className="max-w-[32rem] text-[17px] leading-relaxed text-ink-muted md:text-xl">{tagline}</p>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/go/book" rel="nofollow" className="btn btn-primary min-h-13 px-7 text-[17px] font-bold">
                {t("nav.book")}
              </a>
              <a href="#services" className="btn btn-outline min-h-13 px-7 text-[17px] font-bold">
                {t("modern.seeServices")}
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 md:p-6">
            <div className={`flex items-center gap-3 ${free ? "justify-between" : "justify-end"}`}>
              {free ? (
                <h2 id="free-title" className="text-lg font-bold">
                  {freeTitle(t, locale, free, today)}
                </h2>
              ) : null}
              <p
                className={`flex shrink-0 items-center gap-1.5 rounded-control px-2.5 py-1 text-[13px] font-semibold ${
                  status.open ? "bg-success-soft text-success-ink" : "bg-paper text-ink-muted"
                }`}
              >
                <span aria-hidden="true" className={`size-2 rounded-full ${status.open ? "bg-success" : "bg-line-strong"}`} />
                {status.text}
              </p>
            </div>
            {free && closest ? (
              <a href={bookAt(closest)} rel="nofollow" className="btn btn-soft min-h-13 w-full text-base font-bold">
                <Icon name="clock" />
                {closestText(t, locale, free, closest, today)}
              </a>
            ) : (
              <p className="text-[15px] text-ink-muted">{t("modern.noFreeTimes")}</p>
            )}
            {laterSlots.length > 0 ? (
              <ul aria-labelledby="free-title" className="grid grid-cols-4 gap-2">
                {laterSlots.map((start) => (
                  <li key={start.toISOString()}>
                    <a href={bookAt(start)} rel="nofollow" className="btn btn-soft h-12 w-full px-0 text-[15px] font-bold">
                      <bdi dir="ltr">{formatLocal(start, "HH:mm", locale)}</bdi>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            {chat ? (
              <a href={chat} target="_blank" rel="noopener noreferrer" className="btn btn-outline min-h-12 w-full">
                <Icon name="chat" size={18} />
                {t("contact.whatsapp")}
                <span className="visually-hidden"> {t("site.newWindow")}</span>
              </a>
            ) : null}
            <InstallButton className="btn btn-outline min-h-12 w-full" />
          </div>
        </div>

        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="" fetchPriority="high" className="aspect-[16/7] w-full rounded-card object-cover" />
        ) : null}

        <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
          {PROMISES.map((promise) => (
            <li key={promise.key} className="flex items-start gap-3 rounded-card bg-paper p-4">
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-control bg-surface text-brand">
                <Icon name={promise.icon} size={20} />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="font-bold">{t(`modern.${promise.key}Title`)}</span>
                <span className="text-sm text-ink-muted">{t(`modern.${promise.key}Text`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section id="services" aria-labelledby="services-title" className="flex scroll-mt-20 flex-col gap-5 border-t border-line py-10 md:py-16">
        <SectionHead
          id="services-title"
          title={t("modern.servicesTitle")}
          intro={t("modern.servicesIntro")}
          more={{ href: lp("/services"), label: t("home.allServices") }}
        />
        <ul className="grid gap-3 md:grid-cols-2 md:gap-4">
          {services.slice(0, 8).map((service) => {
            const serviceName = pick(locale, service, "name");
            const includes = pick(locale, service, "includes");
            return (
              <li key={service.id}>
                <article className="flex h-full items-center gap-4 rounded-card border border-line bg-surface p-4 md:p-5">
                  <span className="flex min-w-0 grow flex-col gap-1">
                    <h3 className="text-lg leading-tight font-bold">{serviceName}</h3>
                    <span className="text-sm text-ink-muted">
                      <Duration minutes={service.durationMin} />
                      {includes ? <> · {includes}</> : null}
                    </span>
                    <span className="text-[15px] font-bold text-brand">
                      {service.bookableOnline
                        ? service.priceFromAgorot > 0
                          ? t("services.from", { price: formatPrice(service.priceFromAgorot, locale) })
                          : t("services.onRequest")
                        : t("services.callToBook")}
                    </span>
                  </span>
                  {service.bookableOnline ? (
                    <a href={`/go/book?service=${service.id}`} rel="nofollow" className="btn btn-primary min-h-11 shrink-0 px-5">
                      {t("modern.book")}
                      <span className="visually-hidden">: {serviceName}</span>
                    </a>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ul>
      </section>

      {gallery.length > 0 ? (
        <section aria-labelledby="gallery-title" className="flex flex-col gap-5 border-t border-line py-10 md:py-16">
          <SectionHead
            id="gallery-title"
            title={t("modern.galleryTitle")}
            more={{ href: lp("/gallery"), label: t("home.seeAllPhotos", { n: isolate(String(gallery.length)) }) }}
          />
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {gallery.slice(0, 8).map((image) => {
              const alt = pick(locale, image, "alt");
              const url = storage.publicUrl(image.storageKey);
              return (
                <li key={image.id} className="aspect-square overflow-hidden rounded-card bg-placeholder">
                  <a href={url} aria-label={t("gallery.open", { alt })} className="block size-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={alt} loading="lazy" decoding="async" className="size-full object-cover" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {products.length > 0 ? (
        <section id="products" aria-labelledby="products-title" className="flex scroll-mt-20 flex-col gap-5 border-t border-line py-10 md:py-16">
          <SectionHead id="products-title" title={t("nav.products")} more={{ href: lp("/products"), label: t("modern.allProducts") }} />
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {products.slice(0, 8).map((product) => {
              const imageUrl = product.imageKey ? storage.publicUrl(product.imageKey) || null : null;
              return (
                <li key={product.id}>
                  <article className="flex h-full flex-col gap-2 rounded-card border border-line bg-surface p-3">
                    <span className="grid aspect-square place-items-center overflow-hidden rounded-control bg-paper">
                      {imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imageUrl} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <BrandMark size={32} className="text-ink-muted" />
                      )}
                    </span>
                    <h3 className="text-[15px] leading-tight font-bold md:text-base">
                      <bdi>{pick(locale, product, "name")}</bdi>
                    </h3>
                    <p className="text-[15px] font-bold text-brand">
                      <Price agorot={product.priceAgorot} />
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Hours and location, and "already booked?" beside them on wide screens. */}
      <div className="grid gap-4 border-t border-line py-10 md:grid-cols-3 md:gap-5 md:py-16">
        <section
          id="hours"
          aria-labelledby="visit-title"
          className="flex scroll-mt-20 flex-col gap-4 rounded-card border border-line bg-surface p-5 md:col-span-2 md:grid md:grid-cols-2 md:gap-8 md:p-7"
        >
          <div className="flex flex-col gap-3">
            <h2 id="visit-title" className="text-2xl font-bold md:text-3xl">
              {t("modern.visitTitle")}
            </h2>
            {profile.address ? (
              <p className="text-[15px] font-semibold">
                <span className="visually-hidden">{t("contact.address")}: </span>
                {profile.address}
              </p>
            ) : null}
            {visitButtons.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {visitButtons.map((button) => (
                  <li key={button.key}>
                    <a
                      href={button.href}
                      {...(button.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="btn btn-soft min-h-11 px-4 text-sm"
                    >
                      <Icon name={button.icon} size={18} />
                      {button.label}
                      {button.external ? <span className="visually-hidden"> {t("site.newWindow")}</span> : null}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div>
            <HoursTable hours={hours} today={weekdayOf(today)} caption={t("home.hoursTitle")} />
          </div>
        </section>

        <section aria-labelledby="manage-title" id="manage" className="scroll-mt-20">
          <Link
            href={lp("/contact")}
            className="flex h-full flex-col justify-between gap-5 rounded-card bg-brand p-5 text-brand-ink no-underline hover:bg-brand-strong hover:text-brand-ink md:p-7"
          >
            <span className="flex flex-col gap-1.5">
              <h2 id="manage-title" className="text-xl font-bold text-brand-ink md:text-2xl">
                {t("home.manageTitle")}
              </h2>
              <span className="text-[15px] text-brand-soft">{t("home.manageText")}</span>
            </span>
            <span className="flex items-center gap-2 font-bold">
              {t("home.manageCta")}
              <Icon name="arrow" size={18} className="ltr:rotate-180" />
            </span>
          </Link>
        </section>
      </div>
    </>
  );
}
