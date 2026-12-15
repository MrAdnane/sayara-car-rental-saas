import { Suspense, lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AREA_ROLES } from "./lib/roles";
import { Eyebrow, Spinner, btnPrimary, btnSecondary } from "./components/ui";
import { useLanguage } from "./i18n/LanguageContext";
import { Landing } from "./pages/Landing";

// Route-level code splitting (Phase 10): the landing page ships in
// the main bundle; every other screen loads on first visit, so a
// catalogue visitor never downloads the agency managers.
const Catalogue = lazy(() =>
  import("./pages/Catalogue").then((m) => ({ default: m.Catalogue })),
);
const VehicleDetail = lazy(() =>
  import("./pages/VehicleDetail").then((m) => ({
    default: m.VehicleDetail,
  })),
);
const Login = lazy(() =>
  import("./pages/Login").then((m) => ({ default: m.Login })),
);
const Register = lazy(() =>
  import("./pages/Register").then((m) => ({ default: m.Register })),
);
const ClientHome = lazy(() =>
  import("./pages/ClientHome").then((m) => ({ default: m.ClientHome })),
);
const AgencyHome = lazy(() =>
  import("./pages/AgencyHome").then((m) => ({ default: m.AgencyHome })),
);
const AdminHome = lazy(() =>
  import("./pages/AdminHome").then((m) => ({ default: m.AdminHome })),
);
const ReservationDocument = lazy(() =>
  import("./pages/ReservationDocument").then((m) => ({
    default: m.ReservationDocument,
  })),
);
const BecomeAgency = lazy(() =>
  import("./pages/BecomeAgency").then((m) => ({
    default: m.BecomeAgency,
  })),
);

function NotFound() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-16 sm:px-8">
      <p
        aria-hidden="true"
        className="font-display text-7xl font-extrabold tracking-tight text-blue-pale"
      >
        404
      </p>
      <Eyebrow>{t("notFound.eyebrow")}</Eyebrow>
      <h1 className="font-display text-4xl font-extrabold tracking-tight text-heading">
        {t("notFound.title")}
      </h1>
      <p className="text-muted">{t("notFound.text")}</p>
      <div className="flex flex-wrap gap-3">
        <Link to="/vehicules" className={btnPrimary}>
          {t("notFound.vehicles")}
        </Link>
        <Link to="/" className={btnSecondary}>
          {t("notFound.home")}
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8">
          <Spinner />
        </div>
      }
    >
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="/vehicules" element={<Catalogue />} />
        <Route path="/vehicules/:id" element={<VehicleDetail />} />
        <Route path="/connexion" element={<Login />} />
        <Route path="/inscription" element={<Register />} />

        <Route element={<ProtectedRoute allowed={AREA_ROLES["/espace-client"]} />}>
          <Route path="/espace-client" element={<ClientHome />} />
        </Route>
        <Route element={<ProtectedRoute allowed={AREA_ROLES["/espace-agence"]} />}>
          <Route path="/espace-agence" element={<AgencyHome />} />
        </Route>
        <Route element={<ProtectedRoute allowed={AREA_ROLES["/admin"]} />}>
          <Route path="/admin" element={<AdminHome />} />
        </Route>
        <Route
          element={
            <ProtectedRoute allowed={AREA_ROLES["/reservations/:id/document"]} />
          }
        >
          <Route
            path="/reservations/:id/document"
            element={<ReservationDocument />}
          />
        </Route>
        <Route
          element={<ProtectedRoute allowed={AREA_ROLES["/devenir-agence"]} />}
        >
          <Route path="/devenir-agence" element={<BecomeAgency />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
