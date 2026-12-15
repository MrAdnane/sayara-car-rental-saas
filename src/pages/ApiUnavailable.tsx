import { Alert, Eyebrow } from "../components/ui";
import { AuthShell } from "../components/AuthShell";
import { useLanguage } from "../i18n/LanguageContext";

/**
 * Shown when the Express API does not answer, so the app explains
 * how to start it instead of crashing or pretending to work.
 */
export function ApiUnavailable() {
  const { t } = useLanguage();
  return (
    <AuthShell standalone>
      <div className="space-y-5">
        <div>
          <Eyebrow>{t("apiDown.eyebrow")}</Eyebrow>
          <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-heading">
            {t("apiDown.title")}
          </h1>
        </div>
        <Alert kind="info">{t("apiDown.text")}</Alert>
        <ol className="list-decimal space-y-2 pl-6 text-ink">
          <li>
            {t("apiDown.step1a")}{" "}
            <code className="rounded bg-mist px-1.5 py-0.5 text-sm">
              backend/.env.example
            </code>{" "}
            {t("apiDown.step1b")}{" "}
            <code className="rounded bg-mist px-1.5 py-0.5 text-sm">
              backend/.env
            </code>{" "}
            {t("apiDown.step1c")}
          </li>
          <li>
            {t("apiDown.step2")}{" "}
            <code className="rounded bg-mist px-1.5 py-0.5 text-sm">
              npm run db:init
            </code>
          </li>
          <li>
            {t("apiDown.step3")}{" "}
            <code className="rounded bg-mist px-1.5 py-0.5 text-sm">
              npm run dev:api
            </code>
          </li>
          <li>{t("apiDown.step4")}</li>
        </ol>
        <p className="text-sm text-muted">{t("apiDown.readme")}</p>
      </div>
    </AuthShell>
  );
}
