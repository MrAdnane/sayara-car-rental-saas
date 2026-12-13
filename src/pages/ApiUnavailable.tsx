import { Alert, Eyebrow } from "../components/ui";
import { AuthShell } from "../components/AuthShell";

/**
 * Shown when the Express API does not answer, so the app explains
 * how to start it instead of crashing or pretending to work.
 */
export function ApiUnavailable() {
  return (
    <AuthShell>
      <div className="space-y-5">
        <div>
          <Eyebrow>Avant de commencer</Eyebrow>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-green-deep">
            API non démarrée
          </h1>
        </div>
        <Alert kind="info">
          L'API Sayara (Node / Express) ne répond pas pour le moment.
          La page d'accueil et l'aperçu du catalogue fonctionnent, mais
          la connexion et les espaces personnels ont besoin de l'API
          et de PostgreSQL.
        </Alert>
        <ol className="list-decimal space-y-2 pl-6 text-ink">
          <li>
            Créez une base PostgreSQL gratuite (Neon) ou utilisez un
            PostgreSQL local, puis copiez{" "}
            <code className="rounded bg-paper-deep px-1.5 py-0.5 text-sm">
              backend/.env.example
            </code>{" "}
            vers{" "}
            <code className="rounded bg-paper-deep px-1.5 py-0.5 text-sm">
              backend/.env
            </code>{" "}
            et remplissez DATABASE_URL et un JWT_SECRET long et aléatoire.
          </li>
          <li>
            Initialisez la base :{" "}
            <code className="rounded bg-paper-deep px-1.5 py-0.5 text-sm">
              npm run db:init
            </code>
          </li>
          <li>
            Démarrez l'API dans un terminal :{" "}
            <code className="rounded bg-paper-deep px-1.5 py-0.5 text-sm">
              npm run dev:api
            </code>
          </li>
          <li>Rechargez cette page.</li>
        </ol>
        <p className="text-sm text-muted">
          Les étapes détaillées (Windows / PowerShell) sont dans le
          README du projet.
        </p>
      </div>
    </AuthShell>
  );
}
