import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { homePathForRole } from "../lib/roles";
import { RouteMap } from "../components/RouteMap";
import { Alert, Eyebrow, btnPrimary, btnQuiet } from "../components/ui";

/** The three seeded demonstration agencies (see backend/db/seed.sql). */
const demoAgencies = [
  { city: "Casablanca", name: "Casa Wheels Location", detail: "Centre-ville et aéroport Mohammed V" },
  { city: "Marrakech", name: "Medina Rent Cars", detail: "Guéliz, avenue Mohammed V" },
  { city: "Agadir", name: "Sahara Drive Location", detail: "Marina d'Agadir" },
];

const steps = [
  {
    number: "01",
    title: "Ouvrez un compte, une seule fois",
    text: "Nom, e-mail, téléphone. Votre permis et votre pièce d'identité seront demandés au moment de réserver, pas à chaque agence : le dossier vous suit d'une ville à l'autre.",
  },
  {
    number: "02",
    title: "Choisissez une ville, puis une agence",
    text: "Chaque agence partenaire publie ses propres véhicules, ses prix en dirhams et sa caution. Vous comparez à dates égales, avec le détail du prix avant de confirmer — jamais un total surprise au comptoir.",
  },
  {
    number: "03",
    title: "Récupérez les clés chez l'agence",
    text: "L'agence valide votre demande, vous présentez vos documents originaux, l'état des lieux se fait ensemble : kilométrage, carburant, photos. La caution et les conditions d'annulation sont celles affichées dès la réservation.",
  },
];

export function Landing() {
  const { apiReachable, user, profile } = useAuth();

  return (
    <div>
      {/* ---------- Hero : texte à gauche, carte de route à droite ---------- */}
      <section className="mx-auto grid w-full max-w-7xl gap-10 px-5 pb-16 pt-10 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:pt-16">
        <div className="flex flex-col justify-center">
          <Eyebrow>Location de voitures · Maroc</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] font-semibold leading-[1.04] tracking-tight text-green-deep sm:text-6xl lg:text-[4.2rem]">
            Une voiture à Casablanca, une autre à Agadir,{" "}
            <em className="font-medium italic text-green">le même compte.</em>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            Sayara réunit des agences de location locales sur une même
            plateforme. Vous gardez un seul dossier client, chaque agence
            garde sa flotte, ses prix et ses clients dans son propre
            espace — sans jamais voir ceux des autres.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/vehicules" className={btnPrimary}>
              Voir les véhicules disponibles
            </Link>
            {user ? (
              <Link to={homePathForRole(profile?.role)} className={btnQuiet}>
                Aller à mon espace
              </Link>
            ) : (
              <>
                <Link to="/inscription" className={btnQuiet}>
                  Créer un compte client
                </Link>
                <Link to="/inscription" className={btnQuiet}>
                  Je gère une agence
                </Link>
              </>
            )}
          </div>
          <p className="mt-6 max-w-xl border-t border-line pt-4 text-sm leading-relaxed text-muted">
            Catalogue et demandes de réservation sont ouverts :
            cherchez par ville et par dates, envoyez votre demande, et
            payez à l'agence au départ. Les trois agences ci-dessous
            sont celles de la démonstration.
          </p>
          {!apiReachable && (
            <div className="mt-5 max-w-xl">
              <Alert kind="info">
                Démonstration locale : l'API n'est pas démarrée, la
                connexion sera disponible après le démarrage décrit
                dans le README (npm run dev:api).
              </Alert>
            </div>
          )}
        </div>

        <figure className="lg:pl-4">
          <RouteMap className="h-auto w-full" />
          <figcaption className="mt-3 flex items-baseline justify-between text-xs text-muted">
            <span>La route de la démonstration, de Casablanca à Agadir.</span>
            <span className="font-semibold uppercase tracking-[0.16em]">3 villes</span>
          </figcaption>
        </figure>
      </section>

      {/* ---------- Agences de démonstration ---------- */}
      <section id="agences" aria-labelledby="agences-titre" className="scroll-mt-24 border-y border-line bg-paper-deep/60">
        <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="agences-titre" className="font-display text-2xl font-semibold tracking-tight text-green-deep sm:text-3xl">
              Villes et agences partenaires
            </h2>
            <p className="text-sm text-muted">Agences fictives, pour la démonstration.</p>
          </div>
          <ul className="mt-8">
            {demoAgencies.map((agency) => (
              <li
                key={agency.name}
                className="grid gap-1 border-t border-line py-5 last:border-b sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-6"
              >
                <Link
                  to={`/vehicules?ville=${encodeURIComponent(agency.city)}`}
                  className="font-display text-xl font-semibold text-green underline-offset-4 hover:underline hover:decoration-sand hover:decoration-2"
                >
                  {agency.city}
                </Link>
                <span className="font-medium text-ink">{agency.name}</span>
                <span className="text-sm text-muted">{agency.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- Comment ça marche ---------- */}
      <section id="comment-ca-marche" aria-labelledby="comment-titre" className="mx-auto w-full max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8">
        <Eyebrow>Le parcours</Eyebrow>
        <h2 id="comment-titre" className="mt-3 font-display text-3xl font-semibold tracking-tight text-green-deep sm:text-4xl">
          Comment ça marche
        </h2>
        <ol className="mt-10">
          {steps.map((step) => (
            <li
              key={step.number}
              className="grid gap-3 border-t border-line py-8 last:border-b md:grid-cols-[7rem_1fr_1.4fr] md:gap-8"
            >
              <span aria-hidden="true" className="font-display text-4xl font-medium text-sand-ink">
                {step.number}
              </span>
              <h3 className="font-display text-xl font-semibold leading-snug text-green-deep">
                {step.title}
              </h3>
              <p className="max-w-xl leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- Clients / agences ---------- */}
      <section id="pour-les-agences" aria-labelledby="deux-publics" className="scroll-mt-24 bg-green text-paper">
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <h2 id="deux-publics" className="sr-only">
            Pour les clients et pour les agences
          </h2>
          <div className="grid gap-12 md:grid-cols-2 md:gap-0">
            <article className="md:border-r md:border-line-dark md:pr-12">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-sand-pale">
                Pour les clients
              </p>
              <h3 className="mt-3 font-display text-3xl font-semibold leading-tight">
                Vos papiers, une fois pour toutes.
              </h3>
              <ul className="mt-6 space-y-4 leading-relaxed text-paper/85">
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Permis et pièce d'identité</strong>{" "}
                  vérifiés par l'agence chez qui vous réservez, visibles par
                  elle seule — pas par les autres agences, pas par
                  l'administration de la plateforme.
                </li>
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Caution et prix affichés</strong>{" "}
                  avant la demande : prix par jour, options, kilométrage
                  inclus, montant de la caution en dirhams.
                </li>
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Un véhicule, une réservation.</strong>{" "}
                  La base de données refuse deux réservations qui se
                  chevauchent sur la même voiture, même envoyées à la même
                  seconde.
                </li>
              </ul>
              {!user && (
                <Link
                  to="/inscription"
                  className="mt-8 inline-flex min-h-11 items-center rounded-[4px] bg-paper px-5 py-2.5 font-semibold text-green-deep transition-colors hover:bg-sand-pale"
                >
                  Créer mon compte
                </Link>
              )}
            </article>

            <article className="md:pl-12">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-sand-pale">
                Pour les agences
              </p>
              <h3 className="mt-3 font-display text-3xl font-semibold leading-tight">
                Votre flotte reste chez vous.
              </h3>
              <ul className="mt-6 space-y-4 leading-relaxed text-paper/85">
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Un espace isolé.</strong>{" "}
                  Véhicules, réservations et documents clients de votre
                  agence sont séparés des autres agences par l'API :
                  chaque requête est limitée à votre agence, pas
                  seulement dans l'écran.
                </li>
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Les échéances suivies.</strong>{" "}
                  Assurance, contrôle technique, vidange : les dates sont
                  enregistrées par véhicule, et un véhicule dont
                  l'assurance a expiré sort du catalogue.
                </li>
                <li className="border-t border-line-dark pt-4">
                  <strong className="font-semibold text-paper">Vos conditions.</strong>{" "}
                  Âge minimum, ancienneté du permis, annulation, caution :
                  chaque agence fixe ses règles, appliquées à ses
                  réservations.
                </li>
              </ul>
              {!user && (
                <Link
                  to="/inscription"
                  className="mt-8 inline-flex min-h-11 items-center rounded-[4px] border border-paper/50 px-5 py-2.5 font-semibold text-paper transition-colors hover:border-paper hover:bg-green-deep"
                >
                  Demander l'adhésion de mon agence
                </Link>
              )}
            </article>
          </div>
        </div>
      </section>
    </div>
  );
}
