"use client";

import type { ReactNode } from "react";
import { type Locale, setMainLocale } from "./locales";

/**
 * Gives the browser the site's main language (setup page, D16), so links built
 * there (language menu, navigation) agree with the server. Set while rendering,
 * before the children, as it is the same for the whole page.
 */
export function MainLocale({ locale, children }: { locale: Locale; children: ReactNode }) {
  setMainLocale(locale);
  return children;
}
