import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { MainLocale } from "@/i18n/MainLocale";
import { mainLocale } from "@/i18n/locales";
import type { ReactNode } from "react";
import { SkipLink } from "@/views/parts/ui/SkipLink";
import { getI18n } from "@/i18n/server";
import { getIdentity, identityStyle } from "@/core/website/identity";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: t("site.name"),
    applicationName: t("site.name"),
    manifest: "/manifest.webmanifest",
    icons: { icon: "/app-icon/192", apple: "/app-icon/180" },
    appleWebApp: { capable: true, title: t("site.name"), statusBarStyle: "default" },
    formatDetection: { telephone: false },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { colours } = await getIdentity();
  return {
    width: "device-width",
    initialScale: 1,
    // Lets the bottom bar sit under the iPhone home indicator, padded by safe-area insets.
    viewportFit: "cover",
    themeColor: colours.brand,
  };
}

/** Shell shared by the public site and the admin: page language and direction. Each group adds its own header. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, dir } = await getI18n();
  // The owner's brand colour (setup page) over client.json's.
  const colours = identityStyle(await getIdentity());
  return (
    <html lang={locale} dir={dir}>
      {colours ? (
        <head>
          <style>{colours}</style>
        </head>
      ) : null}
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <MainLocale locale={mainLocale()}>
            <SkipLink />
            {children}
          </MainLocale>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
