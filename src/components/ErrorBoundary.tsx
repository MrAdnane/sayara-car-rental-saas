import { Component, type ReactNode } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { Eyebrow, btnPrimary, btnSecondary } from "./ui";

/**
 * Last-resort error boundary (Phase 10). If a render throws, the
 * visitor gets a clear FR/EN message and a reload button instead of
 * a blank page. It must sit inside LanguageProvider so the fallback
 * can speak the chosen language; the class component only catches,
 * the fallback itself is a normal function component with hooks.
 */
function ErrorFallback() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-16 sm:px-8">
      <Eyebrow>{t("errorBoundary.eyebrow")}</Eyebrow>
      <h1 className="font-display text-4xl font-extrabold tracking-tight text-heading">
        {t("errorBoundary.title")}
      </h1>
      <p className="leading-relaxed text-muted">{t("errorBoundary.text")}</p>
      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          className={btnPrimary}
          onClick={() => window.location.reload()}
        >
          {t("errorBoundary.reload")}
        </button>
        {/* Plain anchor, not a router Link: after a crash a full
            navigation home is safer than client-side routing. */}
        <a href="/" className={btnSecondary}>
          {t("errorBoundary.home")}
        </a>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Keep the real error in the console for debugging; never show
    // internals to the visitor.
    console.error("Sayara interface error:", error);
  }

  render() {
    return this.state.failed ? <ErrorFallback /> : this.props.children;
  }
}
