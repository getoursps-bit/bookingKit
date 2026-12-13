"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { useI18n } from "@/i18n/client";
import { localePath, LOCALES, PACKS, splitLocale } from "@/i18n/locales";
import { Icon } from "@/views/parts/ui/Icon";

type Props = {
  /** Classes for the button that opens the menu. */
  className?: string;
  /** Open the menu upwards (for the footer). */
  up?: boolean;
};

/**
 * A globe and the page's language code; it opens a menu of the site's
 * languages, each written in its own language. A native <details>, so it works
 * without JavaScript and by keyboard; the script only closes it on a click
 * outside or Escape.
 */
function Menu({ className = "", up = false }: Props) {
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { path } = splitLocale(pathname);
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      const details = menu.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !details.contains(event.target as Node)) {
        details.open = false;
        if (event instanceof KeyboardEvent) details.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details ref={menu} className="relative">
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control px-2 font-bold [&::-webkit-details-marker]:hidden ${className}`}
      >
        <Icon name="globe" size={18} />
        <span className="uppercase">{locale}</span>
        <span className="visually-hidden">
          {" "}
          {t("site.language")}: {PACKS[locale].name}
        </span>
      </summary>
      <ul
        className={`absolute end-0 z-50 flex min-w-40 flex-col overflow-hidden rounded-[10px] border border-line bg-surface p-1 text-ink shadow-[var(--shadow-float)] ${
          up ? "bottom-full mb-2" : "top-full mt-2"
        }`}
      >
        {LOCALES.map((code) => (
          <li key={code}>
            {/* A full page load: the language changes the page direction and every string. */}
            <a
              href={localePath(code, `${path}${search ? `?${search}` : ""}`)}
              lang={code}
              hrefLang={code}
              aria-current={code === locale ? "true" : undefined}
              className="flex min-h-11 items-center gap-2 rounded-[6px] ps-2 pe-3 text-[15px] font-semibold text-ink no-underline hover:bg-paper hover:text-ink aria-[current]:text-brand"
            >
              {/* The same room on every line, so the names line up. */}
              <span aria-hidden="true" className="grid size-[18px] shrink-0 place-items-center">
                {code === locale ? <Icon name="check" size={18} /> : null}
              </span>
              {PACKS[code].name}
              <span className="ms-auto ps-3 text-xs font-bold text-ink-muted uppercase">{code}</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The language menu. Nothing on a one-language site. */
export function LanguageSwitch(props: Props) {
  if (LOCALES.length < 2) return null;
  return (
    <Suspense fallback={null}>
      <Menu {...props} />
    </Suspense>
  );
}
