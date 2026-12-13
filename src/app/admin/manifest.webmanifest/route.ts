import { NextResponse } from "next/server";
import { theme } from "@/brand";
import { getIdentity } from "@/core/website/identity";
import { currentMainLocale } from "@/core/platform/main-language";
import { dirOf } from "@/i18n/locales";
import { translator } from "@/i18n/translator";

export const dynamic = "force-dynamic";

/** The admin's own installable app: scope /admin/, so it opens straight into the admin. */
export async function GET() {
  const main = await currentMainLocale();
  const t = translator(main);
  const identity = await getIdentity();
  return NextResponse.json(
    {
      id: "/admin/",
      name: `${identity.name(main)} – ${t("admin.short")}`,
      short_name: t("admin.short"),
      lang: main,
      dir: dirOf(main),
      start_url: "/admin/",
      scope: "/admin/",
      display: "standalone",
      theme_color: identity.colours.brand,
      background_color: theme.colors.canvas,
      icons: [
        { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/app-icon/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
