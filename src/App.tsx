import { Link, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AREA_ROLES } from "./lib/roles";
import { Eyebrow, btnPrimary } from "./components/ui";
import { Landing } from "./pages/Landing";
import { Catalogue } from "./pages/Catalogue";
import { VehicleDetail } from "./pages/VehicleDetail";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { ClientHome } from "./pages/ClientHome";
import { AgencyHome } from "./pages/AgencyHome";
import { AdminHome } from "./pages/AdminHome";

function NotFound() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-16 sm:px-8">
      <Eyebrow>Erreur 404</Eyebrow>
      <h1 className="font-display text-4xl font-semibold tracking-tight text-green-deep">Page introuvable</h1>
      <p className="text-muted">
        Cette page n'existe pas. Le catalogue des véhicules, lui, est
        bien ouvert.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link to="/vehicules" className={btnPrimary}>
          Voir les véhicules
        </Link>
        <Link to="/" className={btnPrimary}>
          Retour à l'accueil
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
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

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
