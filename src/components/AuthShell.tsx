import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LanguageToggle, useLanguage } from "../i18n/LanguageContext";
import { ThemeToggle } from "../theme/ThemeContext";
import { Logo } from "./Logo";

/**
 * Auth layout: form on the left, the night hero image on the right
 * (desktop). On mobile the image becomes a slim navy banner so the
 * form stays first and fully usable at 360px.
 */
export function AuthShell({
  children,
  standalone = false,
}: {
  children: ReactNode;
  /**
   * True only when the shell renders without the public Layout
   * header (the API-unavailable screen): then it carries its own
   * logo + theme/language toggles. Inside the Layout those already
   * exist in the header — repeating them was a duplicate-control
   * catch, so the default shows neither.
   */
  standalone?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <div className="grid lg:min-h-[calc(100vh-4.5rem)] lg:grid-cols-[1.05fr_1fr]">
      <div className="relative bg-navy text-white lg:order-2">
        <img
          src="/hero-night-1280.webp"
          srcSet="/hero-night-768.webp 768w, /hero-night-1280.webp 1280w"
          sizes="(min-width: 1024px) 50vw, 100vw"
          alt={t("home.heroAlt")}
          className="h-40 w-full object-cover object-[72%_80%] sm:h-52 lg:absolute lg:inset-0 lg:h-full"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-navy/90 via-navy/25 to-transparent"
        />
        <div className="absolute inset-x-0 bottom-0 hidden p-10 lg:block">
          <p className="text-[0.72rem] font-bold uppercase tracking-[0.22em] text-amber">
            {t("home.eyebrow")}
          </p>
          <p className="mt-3 max-w-md font-display text-3xl font-extrabold leading-tight tracking-tight">
            {t("home.title")}
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-cloud-muted">
            {t("home.demoNote")}
          </p>
        </div>
      </div>

      <div className="flex flex-col px-5 py-10 sm:px-10 lg:order-1 lg:justify-center lg:py-14">
        <div className="mx-auto w-full max-w-md">
          {standalone && (
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
              <Link to="/" aria-label={t("nav.homeAria")} className="text-heading">
                <Logo />
              </Link>
              <span className="inline-flex items-center gap-1 rounded-lg bg-navy p-1">
                <ThemeToggle />
                <LanguageToggle />
              </span>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
