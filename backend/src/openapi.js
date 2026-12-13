// Hand-written OpenAPI document, served at /api/openapi.json with a
// Swagger UI at /api/docs. Keep it in sync when routes change: it is
// the REST documentation of the project.

const bearer = [{ bearerAuth: [] }];

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Sayara API",
    version: "0.5.0",
    description:
      "API REST de Sayara, plateforme multi-agences de location de voitures au Maroc. " +
      "Les erreurs sont en français, au format { error: string }.",
  },
  servers: [{ url: "http://localhost:4000", description: "Développement local" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: {
    "/api/health": {
      get: {
        summary: "État de l'API",
        responses: { 200: { description: "API en ligne" } },
      },
    },
    "/api/auth/register": {
      post: {
        summary: "Créer un compte client (toujours rôle client)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["full_name", "email", "password"],
                properties: {
                  full_name: { type: "string" },
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                  phone: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Compte créé, token JWT retourné" },
          400: { description: "Données invalides" },
          409: { description: "E-mail déjà utilisé" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        summary: "Se connecter",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Token JWT, utilisateur et appartenance" },
          401: { description: "E-mail ou mot de passe incorrect" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        summary: "Utilisateur connecté et son agence éventuelle",
        security: bearer,
        responses: { 200: { description: "Profil et appartenance" }, 401: { description: "Non connecté" } },
      },
    },
    "/api/vehicules": {
      get: {
        summary: "Rechercher les véhicules disponibles à des dates",
        parameters: [
          { name: "depart", in: "query", required: true, schema: { type: "string", format: "date-time" } },
          { name: "retour", in: "query", required: true, schema: { type: "string", format: "date-time" } },
          { name: "ville", in: "query", schema: { type: "string" } },
          { name: "categorie", in: "query", schema: { type: "string" } },
          { name: "boite", in: "query", schema: { type: "string", enum: ["manual", "automatic"] } },
          { name: "carburant", in: "query", schema: { type: "string", enum: ["petrol", "diesel", "hybrid", "electric"] } },
          { name: "places", in: "query", schema: { type: "integer" } },
          { name: "prix-max", in: "query", schema: { type: "number" } },
          { name: "tri", in: "query", schema: { type: "string", enum: ["prix-asc", "prix-desc"] } },
        ],
        responses: {
          200: { description: "Véhicules libres sur la période, champs publics uniquement" },
          400: { description: "Dates ou filtres invalides" },
        },
      },
    },
    "/api/vehicules/{id}": {
      get: {
        summary: "Fiche publique d'un véhicule et sa disponibilité",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "depart", in: "query", required: true, schema: { type: "string", format: "date-time" } },
          { name: "retour", in: "query", required: true, schema: { type: "string", format: "date-time" } },
        ],
        responses: {
          200: { description: "Véhicule, conditions et disponibilité" },
          404: { description: "Véhicule introuvable ou non public" },
        },
      },
    },
    "/api/agences/demande": {
      post: {
        summary: "Demander l'adhésion d'une agence (née en attente)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "city", "phone"],
                properties: {
                  name: { type: "string" },
                  city: { type: "string" },
                  phone: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Agence créée en statut pending" },
          409: { description: "Déjà membre d'une agence" },
        },
      },
    },
    "/api/agences/moi": {
      get: {
        summary: "Mon agence et ses compteurs réels",
        security: bearer,
        responses: {
          200: { description: "Agence, rôle du membre et compteurs" },
          404: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/reservations": {
      post: {
        summary: "Demander une réservation (client uniquement)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["vehicle_id", "starts_at", "ends_at"],
                properties: {
                  vehicle_id: { type: "string", format: "uuid" },
                  starts_at: { type: "string", format: "date-time" },
                  ends_at: { type: "string", format: "date-time" },
                  pickup_branch_id: { type: "string", format: "uuid", nullable: true },
                  return_branch_id: { type: "string", format: "uuid", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Réservation créée (pending ou confirmed selon l'agence), prix calculé par le serveur" },
          400: { description: "Dates ou agence de départ/retour invalides" },
          403: { description: "Rôle non client" },
          404: { description: "Véhicule introuvable ou non réservable" },
          409: { description: "Véhicule déjà réservé, en entretien ou documents non à jour" },
        },
      },
    },
    "/api/reservations/moi": {
      get: {
        summary: "Mes réservations (client connecté)",
        security: bearer,
        responses: { 200: { description: "Réservations du client, plus récentes d'abord" } },
      },
    },
    "/api/agences/reservations": {
      get: {
        summary: "Réservations reçues par mon agence (en attente d'abord)",
        security: bearer,
        parameters: [
          { name: "statut", in: "query", schema: { type: "string", enum: ["pending", "confirmed", "in_progress", "completed", "rejected", "cancelled_client", "cancelled_agency", "expired", "no_show"] } },
        ],
        responses: {
          200: { description: "Réservations de l'agence du membre connecté" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/reservations/{id}/statut": {
      patch: {
        summary: "Changer le statut d'une réservation (transitions strictes)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["confirmed", "rejected", "cancelled_client", "cancelled_agency", "in_progress", "completed"] },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Réservation mise à jour" },
          403: { description: "Action interdite pour ce rôle" },
          404: { description: "Réservation introuvable (ou d'un autre client/agence)" },
          409: { description: "Transition impossible depuis le statut actuel" },
        },
      },
    },
    "/api/admin/stats": {
      get: {
        summary: "Totaux agrégés de la plateforme (super admin)",
        security: bearer,
        responses: { 200: { description: "Statistiques agrégées" }, 403: { description: "Rôle insuffisant" } },
      },
    },
    "/api/admin/agences": {
      get: {
        summary: "Toutes les agences (super admin)",
        security: bearer,
        responses: { 200: { description: "Liste des agences" }, 403: { description: "Rôle insuffisant" } },
      },
    },
    "/api/admin/agences/{id}/statut": {
      patch: {
        summary: "Approuver, suspendre ou remettre en attente une agence",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["pending", "approved", "suspended"] },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Agence mise à jour" },
          403: { description: "Rôle insuffisant" },
          404: { description: "Agence introuvable" },
        },
      },
    },
  },
};
