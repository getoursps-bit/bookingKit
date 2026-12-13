import type { MetadataRoute } from "next";
import { theme } from "@/brand";
import { getIdentity } from "@/core/website/identity";
import { DEFAULT_LOCALE, dirOf } from "@/i18n/locales";
import { translator } from "@/i18n/translator";

// Read per request: the name and colour are the owner's (setup page).
export const dynamic = "force-dynamic";

/** Lets visitors install the site as an app on phones and desktops. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = translator(DEFAULT_LOCALE);
  const identity = await getIdentity();
  const name = identity.name(DEFAULT_LOCALE);
  return {
    id: "/",
    name: `${name} – ${t("home.eyebrow")}`,
    short_name: name,
    description: t("pwa.description"),
    lang: DEFAULT_LOCALE,
    dir: dirOf(DEFAULT_LOCALE),
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    theme_color: identity.colours.brand,
    background_color: theme.colors.canvas,
    categories: ["lifestyle", "shopping"],
    icons: [
      { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: t("nav.book"), url: "/go/book", icons: [{ src: "/app-icon/96", sizes: "96x96", type: "image/png" }] },
      { name: t("nav.services"), url: "/services" },
      { name: t("nav.hours"), url: "/hours" },
    ],
  };
}
