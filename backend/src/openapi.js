// Hand-written OpenAPI document, served at /api/openapi.json with a
// Swagger UI at /api/docs. Keep it in sync when routes change: it is
// the REST documentation of the project.

const bearer = [{ bearerAuth: [] }];

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Sayara API",
    version: "1.1.0",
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
          429: { description: "Trop de créations de compte depuis cette adresse (5/heure), Retry-After indiqué" },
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
          429: { description: "Trop de tentatives de connexion (10/15 min par IP + e-mail, 30/15 min par IP), Retry-After indiqué" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        summary: "Utilisateur connecté et son agence éventuelle",
        security: bearer,
        responses: { 200: { description: "Profil et appartenance" }, 401: { description: "Non connecté" } },
      },
      patch: {
        summary: "Modifier mon nom et mon téléphone (e-mail non modifiable)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  full_name: { type: "string" },
                  phone: { type: "string", nullable: true, description: "Numéro marocain normalisé ; null efface" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Profil et appartenance mis à jour" },
          400: { description: "Nom ou téléphone invalide, ou aucune modification" },
        },
      },
    },
    "/api/auth/change-password": {
      post: {
        summary: "Changer mon mot de passe (actuel requis)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["current_password", "new_password"],
                properties: {
                  current_password: { type: "string", format: "password" },
                  new_password: { type: "string", format: "password", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Mot de passe changé" },
          400: { description: "Mot de passe actuel incorrect, nouveau trop court ou identique" },
        },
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
      patch: {
        summary: "Modifier le nom et la ville de mon agence (propriétaire, slug inchangé)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  city: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Agence mise à jour, catalogue à jour immédiatement" },
          400: { description: "Nom ou ville invalide, ou aucune modification" },
          403: { description: "Agent : seul le propriétaire modifie le profil" },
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
          429: { description: "Trop de demandes de réservation (20/heure par client), Retry-After indiqué" },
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
        summary: "Changer le statut d'une réservation (transitions strictes ; inspection requise au départ et au retour)",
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
                  inspection: {
                    type: "object",
                    description: "Requis pour in_progress (départ) et completed (retour) : état des lieux enregistré dans la même transaction",
                    required: ["odometer_km", "fuel_level"],
                    properties: {
                      odometer_km: { type: "integer", minimum: 0 },
                      fuel_level: { type: "string", enum: ["empty", "quarter", "half", "three_quarters", "full"] },
                      notes: { type: "string" },
                    },
                  },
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
    "/api/agences/vehicules": {
      get: {
        summary: "Ma flotte complète (non publiés inclus), agences et catégories",
        security: bearer,
        responses: {
          200: { description: "Véhicules de mon agence, documents, entretiens à venir, compteurs" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
      post: {
        summary: "Ajouter un véhicule à mon agence (né non publié par défaut)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["brand", "model", "year", "plate_number", "transmission", "fuel", "daily_price"],
                properties: {
                  brand: { type: "string" },
                  model: { type: "string" },
                  year: { type: "integer" },
                  plate_number: { type: "string", example: "48291-A-6" },
                  branch_id: { type: "string", format: "uuid", nullable: true },
                  category_id: { type: "string", format: "uuid", nullable: true },
                  transmission: { type: "string", enum: ["manual", "automatic"] },
                  fuel: { type: "string", enum: ["petrol", "diesel", "hybrid", "electric"] },
                  seats: { type: "integer" },
                  mileage_km: { type: "integer" },
                  photo_url: { type: "string", nullable: true, description: "Photo principale : URL http(s), chemin local (/cars/...) ou data URI d'une photo envoyée" },
                  daily_price: { type: "number" },
                  deposit: { type: "number" },
                  status: { type: "string", enum: ["active", "maintenance", "out_of_service"] },
                  published: { type: "boolean", default: false },
                  insurance_expires_at: { type: "string", format: "date", nullable: true },
                  technical_inspection_expires_at: { type: "string", format: "date", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Véhicule créé dans mon agence (agency_id du corps ignoré)" },
          400: { description: "Champs invalides" },
          409: { description: "Plaque déjà utilisée dans mon agence" },
        },
      },
    },
    "/api/agences/vehicules/{id}": {
      patch: {
        summary: "Modifier mon véhicule (publication, prix, photo…)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Véhicule mis à jour ; les réservations existantes gardent leur prix" },
          400: { description: "Champs invalides" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
          409: { description: "Plaque déjà utilisée dans mon agence" },
        },
      },
      delete: {
        summary: "Supprimer mon véhicule (seulement sans aucune réservation)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Véhicule supprimé" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
          409: { description: "Historique de réservations : dépublier au lieu de supprimer" },
        },
      },
    },
    "/api/agences/vehicules/{id}/photos": {
      get: {
        summary: "Galerie photos de mon véhicule (8 max, 600 Ko par photo)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Photos (data URIs), photo principale et limites" },
          403: { description: "Aucune agence rattachée au compte" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
        },
      },
      post: {
        summary: "Envoyer une photo (data URI JPEG/PNG/WebP, corps JSON max 900 Ko)",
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
                required: ["data_uri"],
                properties: {
                  data_uri: { type: "string", description: "data:image/jpeg|png|webp;base64,... (600 Ko max, type vérifié sur les octets)" },
                  make_primary: { type: "boolean", default: false, description: "La première photo devient principale automatiquement" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Photo ajoutée ; galerie à jour" },
          400: { description: "Image invalide (type ou contenu)" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
          409: { description: "Galerie pleine (8 photos)" },
          413: { description: "Photo trop volumineuse" },
        },
      },
    },
    "/api/agences/vehicules/{id}/photos/order": {
      put: {
        summary: "Réordonner la galerie (tous les ids, une fois chacun)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Galerie réordonnée" },
          400: { description: "Ordre invalide" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
        },
      },
    },
    "/api/agences/vehicules/{id}/photos/{photoId}/primary": {
      post: {
        summary: "Définir la photo principale du catalogue",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "photoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Photo principale mise à jour (photo_url synchronisé)" },
          404: { description: "Véhicule ou photo introuvable" },
        },
      },
    },
    "/api/agences/vehicules/{id}/photos/{photoId}": {
      delete: {
        summary: "Supprimer une photo (la suivante devient principale)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "photoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Photo supprimée ; galerie à jour" },
          404: { description: "Véhicule ou photo introuvable" },
        },
      },
    },
    "/api/agences/vehicules/{id}/documents": {
      put: {
        summary: "Dates d'expiration assurance / contrôle technique (null = retirer)",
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
                properties: {
                  insurance_expires_at: { type: "string", format: "date", nullable: true },
                  technical_inspection_expires_at: { type: "string", format: "date", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Documents mis à jour, catalogue recalculé immédiatement" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
        },
      },
    },
    "/api/agences/vehicules/{id}/maintenance": {
      get: {
        summary: "Entretiens à venir de mon véhicule",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Blocs d'entretien" }, 404: { description: "Véhicule introuvable" } },
      },
      post: {
        summary: "Bloquer une période d'entretien",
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
                required: ["starts_at", "ends_at", "reason"],
                properties: {
                  starts_at: { type: "string", format: "date-time" },
                  ends_at: { type: "string", format: "date-time" },
                  reason: { type: "string" },
                  cost: { type: "number", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Entretien créé, véhicule masqué du catalogue sur la période" },
          400: { description: "Dates ou motif invalides" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
          409: { description: "Chevauche un entretien ou une réservation active" },
        },
      },
    },
    "/api/agences/vehicules/{id}/maintenance/{blockId}": {
      delete: {
        summary: "Retirer un bloc d'entretien",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "blockId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Entretien retiré" }, 404: { description: "Véhicule ou entretien introuvable" } },
      },
    },
    "/api/agences/vehicules/{id}/historique-entretien": {
      get: {
        summary: "Historique d'entretien de mon véhicule (travaux effectués, échéances calculées)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Enregistrements plus récents d'abord ; due.status overdue/due_soon (≤ 1 000 km ou ≤ 30 j)/ok/none, superseded pour les anciens du même type" },
          403: { description: "Aucune agence rattachée au compte" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
        },
      },
      post: {
        summary: "Enregistrer un entretien effectué (vidange, freins...) — ne bloque pas le catalogue",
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
                required: ["service_date", "type", "odometer_km"],
                properties: {
                  service_date: { type: "string", format: "date", description: "Date des travaux effectués, jamais dans le futur" },
                  type: { type: "string", enum: ["oil_change", "brakes", "tires", "battery", "suspension", "engine", "other"], description: "oil_change = vidange" },
                  odometer_km: { type: "integer", minimum: 0 },
                  provider: { type: "string", description: "Prestataire (garage), optionnel" },
                  cost: { type: "number", nullable: true, minimum: 0 },
                  notes: { type: "string" },
                  next_due_km: { type: "integer", nullable: true, description: "Prochaine échéance en km, après odometer_km" },
                  next_due_date: { type: "string", format: "date", nullable: true, description: "Prochaine échéance en date, après service_date" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Entretien enregistré ; le kilométrage du véhicule avance si l'entretien est au-delà" },
          400: { description: "Date future, type inconnu, coût négatif ou échéance incohérente" },
          404: { description: "Véhicule introuvable (ou d'une autre agence)" },
        },
      },
    },
    "/api/agences/vehicules/{id}/historique-entretien/{recordId}": {
      patch: {
        summary: "Modifier un entretien de l'historique (partiel, null efface les champs optionnels)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "recordId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["service_date", "type", "odometer_km"],
                properties: {
                  service_date: { type: "string", format: "date", description: "Date des travaux effectués, jamais dans le futur" },
                  type: { type: "string", enum: ["oil_change", "brakes", "tires", "battery", "suspension", "engine", "other"], description: "oil_change = vidange" },
                  odometer_km: { type: "integer", minimum: 0 },
                  provider: { type: "string", description: "Prestataire (garage), optionnel" },
                  cost: { type: "number", nullable: true, minimum: 0 },
                  notes: { type: "string" },
                  next_due_km: { type: "integer", nullable: true, description: "Prochaine échéance en km, après odometer_km" },
                  next_due_date: { type: "string", format: "date", nullable: true, description: "Prochaine échéance en date, après service_date" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Entretien mis à jour, historique recalculé" },
          400: { description: "Valeurs invalides ou échéance incohérente" },
          404: { description: "Véhicule ou entretien introuvable" },
        },
      },
      delete: {
        summary: "Supprimer un entretien de l'historique",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "recordId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Entretien supprimé, historique recalculé" },
          404: { description: "Véhicule ou entretien introuvable" },
        },
      },
    },
    "/api/agences/clients": {
      get: {
        summary: "Mes clients (dérivés de mes réservations uniquement)",
        security: bearer,
        parameters: [
          { name: "q", in: "query", schema: { type: "string" }, description: "Recherche nom, e-mail ou téléphone" },
        ],
        responses: {
          200: { description: "Clients avec nombre de réservations, locations terminées, dernière réservation et total des locations terminées — chez mon agence uniquement. Aucune activation/désactivation de compte" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/agences/clients/{clientId}": {
      get: {
        summary: "Fiche d'un de mes clients et ses réservations chez mon agence uniquement",
        security: bearer,
        parameters: [
          { name: "clientId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Fiche client + ses réservations avec mon agence (jamais celles d'autres agences)" },
          403: { description: "Aucune agence rattachée au compte" },
          404: { description: "Client introuvable (aucune réservation chez mon agence)" },
        },
      },
    },
    "/api/reservations/{id}/document": {
      get: {
        summary: "Données facture / contrat imprimable de ma réservation",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Réservation complète (plaque incluse : document privé des deux parties), options, paiements, solde, états des lieux, conditions actuelles de l'agence étiquetées comme telles ; montants en MAD, aucune mention de taxe" },
          404: { description: "Réservation introuvable (autre client/agence, ou super admin exclu des documents privés)" },
        },
      },
    },
    "/api/agences/alertes": {
      get: {
        summary: "Alertes de ma flotte (documents, entretiens dus/en retard, blocages, non publiés)",
        security: bearer,
        responses: {
          200: { description: "Alertes calculées, triées par gravité ; aucun e-mail envoyé" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/agences/parametres": {
      get: {
        summary: "Paramètres de mon agence (confirmation, délais, conditions)",
        security: bearer,
        responses: {
          200: { description: "Paramètres de mon agence uniquement" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
      patch: {
        summary: "Modifier les paramètres de mon agence (partiel, propriétaire uniquement)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  auto_confirm: { type: "boolean" },
                  hold_expiry_hours: { type: "integer", minimum: 1, maximum: 168 },
                  buffer_minutes: { type: "integer", minimum: 0, maximum: 1440 },
                  min_driver_age: { type: "integer", minimum: 18, maximum: 99 },
                  min_license_years: { type: "integer", minimum: 0, maximum: 50 },
                  included_km_per_day: { type: "integer", minimum: 0, maximum: 2000 },
                  extra_km_price: { type: "number", minimum: 0, maximum: 100 },
                  cancellation_free_hours: { type: "integer", minimum: 0, maximum: 720 },
                  deposit_default: { type: "number", minimum: 0, maximum: 100000 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Paramètres mis à jour (nouvelles réservations uniquement)" },
          400: { description: "Valeur hors limites ou aucun paramètre" },
          403: { description: "Aucune agence, ou agent (propriétaire uniquement)" },
        },
      },
    },
    "/api/agences/succursales": {
      get: {
        summary: "Mes succursales avec compteurs (véhicules, réservations à venir)",
        security: bearer,
        responses: {
          200: { description: "Succursales de mon agence uniquement" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
      post: {
        summary: "Créer une succursale dans mon agence (propriétaire uniquement)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "city"],
                properties: {
                  name: { type: "string" },
                  city: { type: "string" },
                  address: { type: "string", nullable: true },
                  phone: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Succursale créée" },
          400: { description: "Données invalides" },
          403: { description: "Aucune agence rattachée au compte" },
          409: { description: "Nom déjà utilisé dans mon agence" },
        },
      },
    },
    "/api/agences/succursales/{id}": {
      patch: {
        summary: "Modifier une de mes succursales (partiel, propriétaire uniquement)",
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
                properties: {
                  name: { type: "string" },
                  city: { type: "string" },
                  address: { type: "string", nullable: true },
                  phone: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Succursale mise à jour" },
          400: { description: "Données invalides" },
          404: { description: "Succursale introuvable (ou autre agence)" },
          409: { description: "Nom déjà utilisé dans mon agence" },
        },
      },
      delete: {
        summary: "Supprimer une de mes succursales (si inutilisée, propriétaire uniquement)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Succursale supprimée" },
          404: { description: "Succursale introuvable (ou autre agence)" },
          409: { description: "Encore utilisée par un véhicule ou une réservation" },
        },
      },
    },
    "/api/agences/planning": {
      get: {
        summary: "Planning de mon agence (fenêtre de dates, jours Africa/Casablanca)",
        security: bearer,
        parameters: [
          { name: "from", in: "query", schema: { type: "string", format: "date" }, description: "Début inclus (défaut : aujourd'hui à Casablanca)" },
          { name: "to", in: "query", schema: { type: "string", format: "date" }, description: "Fin incluse (défaut : début + 6 jours, 31 jours maximum)" },
        ],
        responses: {
          200: { description: "Réservations de mon agence chevauchant la fenêtre (en attente, confirmées, en cours, terminées) + départs/retours d'aujourd'hui et des 7 prochains jours" },
          400: { description: "Dates invalides ou fenêtre de plus de 31 jours" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/agences/rapports": {
      get: {
        summary: "Rapports de mon agence (30 jours, chiffres calculés)",
        security: bearer,
        responses: {
          200: { description: "Demandes par statut (créées sous 30 jours), revenu des locations terminées (retour sous 30 jours), montant confirmé à venir (30 jours, pas encore gagné), taux d'occupation (confirmées + en cours, véhicules publiés actifs), véhicules les plus loués, demandes en attente et âge de la plus ancienne" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
    },
    "/api/notifications": {
      get: {
        summary: "Notifications calculées selon le rôle (aucun e-mail, aucun état lu/non lu)",
        security: bearer,
        responses: {
          200: { description: "Agence : départs du jour, demandes en attente, documents expirés/manquants/expirant sous 30 jours, entretiens dus sous 1 000 km / 30 jours ou en retard. Client : confirmation/refus des 7 derniers jours, départ demain. Super admin : demandes d'agence en attente" },
          401: { description: "Non connecté" },
        },
      },
    },
    "/api/reservations/{id}/inspections": {
      get: {
        summary: "États des lieux départ/retour de ma réservation (lecture)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Inspections pickup et return (null si absentes)" },
          404: { description: "Réservation introuvable (ou d'un autre client/agence)" },
        },
      },
    },
    "/api/reservations/{id}/inspections/{type}": {
      put: {
        summary: "Enregistrer ou corriger un état des lieux (agence uniquement)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "type", in: "path", required: true, schema: { type: "string", enum: ["pickup", "return"] } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["odometer_km", "fuel_level"],
                properties: {
                  odometer_km: { type: "integer", minimum: 0 },
                  fuel_level: { type: "string", enum: ["empty", "quarter", "half", "three_quarters", "full"] },
                  notes: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Inspection enregistrée ; kilométrage du véhicule relevé au retour si supérieur" },
          400: { description: "Kilométrage retour inférieur au départ, ou champs invalides" },
          403: { description: "Client : lecture seule" },
          404: { description: "Réservation introuvable (ou autre agence)" },
          409: { description: "Statut incompatible (départ en cours/terminée, retour terminée)" },
        },
      },
    },
    "/api/reservations/{id}/paiements": {
      get: {
        summary: "Paiements manuels et solde restant de ma réservation",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Paiements, payment_status, total, déjà payé, solde restant" },
          404: { description: "Réservation introuvable (ou d'un autre client/agence)" },
        },
      },
      post: {
        summary: "Enregistrer un paiement manuel reçu à l'agence (aucun paiement en ligne)",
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
                required: ["amount", "method"],
                properties: {
                  amount: { type: "number", exclusiveMinimum: 0 },
                  method: { type: "string", enum: ["cash", "bank_transfer", "card_on_site"] },
                  paid_at: { type: "string", format: "date", nullable: true, description: "Optionnel, passé uniquement ; défaut aujourd'hui" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Paiement enregistré ; payment_status recalculé (unpaid / deposit_paid = partiellement payé / paid)" },
          400: { description: "Montant, mode ou date invalides" },
          403: { description: "Client : lecture seule" },
          404: { description: "Réservation introuvable (ou autre agence)" },
          409: { description: "Surpaiement, déjà entièrement payée, ou statut non payable (confirmée/en cours/terminée uniquement)" },
        },
      },
    },
    "/api/agences/equipe": {
      get: {
        summary: "Équipe de mon agence (propriétaire uniquement)",
        security: bearer,
        responses: {
          200: { description: "Propriétaire et agents, avec leurs succursales" },
          403: { description: "Agent ou client : équipe réservée au propriétaire" },
        },
      },
      post: {
        summary: "Ajouter un compte client existant comme agent (propriétaire)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: {
                  email: { type: "string", format: "email" },
                  branch_ids: { type: "array", items: { type: "string", format: "uuid" } },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Agent ajouté, rôle promu client -> agent" },
          400: { description: "E-mail invalide ou succursale d'une autre agence" },
          403: { description: "Agent : seul le propriétaire gère l'équipe" },
          404: { description: "Aucun compte avec cet e-mail" },
          409: { description: "Déjà membre d'une agence, ou compte non client" },
        },
      },
    },
    "/api/agences/equipe/{userId}": {
      patch: {
        summary: "Remplacer les succursales d'un agent (propriétaire)",
        security: bearer,
        parameters: [
          { name: "userId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["branch_ids"],
                properties: {
                  branch_ids: { type: "array", items: { type: "string", format: "uuid" } },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Agent mis à jour" },
          400: { description: "Succursale d'une autre agence" },
          404: { description: "Membre introuvable dans mon agence" },
          409: { description: "Le propriétaire n'a pas de succursales assignées" },
        },
      },
      delete: {
        summary: "Retirer un agent de l'équipe (propriétaire, rétrogradé client)",
        security: bearer,
        parameters: [
          { name: "userId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Agent retiré, succursales effacées, rôle revenu à client" },
          404: { description: "Membre introuvable dans mon agence" },
          409: { description: "Propriétaire ou soi-même : retrait refusé" },
        },
      },
    },
    "/api/agences/categories": {
      get: {
        summary: "Catégories de mon agence avec compteurs (tout membre)",
        security: bearer,
        responses: {
          200: { description: "Mes catégories uniquement" },
          403: { description: "Aucune agence rattachée au compte" },
        },
      },
      post: {
        summary: "Créer une catégorie dans mon agence (propriétaire)",
        security: bearer,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: { name: { type: "string" } },
              },
            },
          },
        },
        responses: {
          201: { description: "Catégorie créée, visible dans le formulaire véhicule" },
          400: { description: "Nom invalide" },
          403: { description: "Agent : seul le propriétaire modifie les catégories" },
          409: { description: "Nom déjà utilisé dans mon agence" },
        },
      },
    },
    "/api/agences/categories/{id}": {
      patch: {
        summary: "Renommer une de mes catégories (propriétaire)",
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
                required: ["name"],
                properties: { name: { type: "string" } },
              },
            },
          },
        },
        responses: {
          200: { description: "Catégorie renommée, filtre catalogue à jour immédiatement" },
          404: { description: "Catégorie introuvable (ou autre agence)" },
          409: { description: "Nom déjà utilisé dans mon agence" },
        },
      },
      delete: {
        summary: "Supprimer une de mes catégories (si inutilisée, propriétaire)",
        security: bearer,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Catégorie supprimée" },
          404: { description: "Catégorie introuvable (ou autre agence)" },
          409: { description: "Encore utilisée par un véhicule" },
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
