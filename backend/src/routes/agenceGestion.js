// Agency management (Phase 9): team, categories and agency profile.
//
// Permission matrix (see middleware/auth.js): these writes are
// OWNER-only. Agents keep the daily operations (fleet, reservations,
// inspections, payments, planning, reports, notifications) and can
// READ settings, branches and categories, but they cannot change
// the agency itself. The team list itself is owner-only too: an
// agent does not need colleagues' e-mails and phone numbers.
//
// Team rules:
// - An agent is an existing registered account, added by e-mail.
//   There is no invitation e-mail in this phase: the person first
//   creates a normal client account, then the owner adds them.
// - Only a plain client with no agency membership can be added.
//   Unknown e-mail, super admin, agency owner, an agent of another
//   agency (or of this one) are all refused in French.
// - Adding promotes users.role client -> agent; removing the last
//   membership demotes agent -> client, so the person can book as a
//   client again. Branch assignments (agent_branches) are cleared
//   on removal and must belong to this agency.
// - The owner can never be removed here, and nobody removes
//   themselves through this endpoint.
//
// Categories are per-agency names (the public catalogue filter
// matches them by name across agencies). Deleting a category still
// used by a vehicle is refused with 409 instead of silently
// detaching vehicles through the ON DELETE SET NULL foreign key.
//
// Agency profile: name and city are editable by the owner; the slug
// never changes, because it is the stable public identifier of the
// agency (URLs, catalogue links) while the display name may evolve.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import {
  cleanEmail,
  isUuid,
  requireText,
  validateEmail,
} from "../utils/validation.js";
import {
  requireAgencyMember,
  requireAgencyOwner,
} from "../middleware/auth.js";

async function audit(db, { agencyId, actorId, action, entity, entityId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, $4, $5)`,
    [agencyId, actorId, action, entity, entityId],
  );
}

// ---------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------

const MEMBER_SELECT = `
  select m.user_id, m.role as member_role, m.created_at,
         u.full_name, u.email, u.phone, u.role as platform_role
  from agency_members m
  join users u on u.id = m.user_id
`;

async function loadMembers(db, agencyId) {
  const { rows } = await db.query(
    `${MEMBER_SELECT}
     where m.agency_id = $1
     order by case m.role when 'owner' then 0 else 1 end, u.full_name`,
    [agencyId],
  );
  const assignments = await db.query(
    `select ab.user_id, b.id, b.name, b.city
     from agent_branches ab
     join branches b on b.id = ab.branch_id
     where b.agency_id = $1
     order by b.name`,
    [agencyId],
  );
  const branchesByUser = new Map();
  for (const row of assignments.rows) {
    const list = branchesByUser.get(row.user_id) ?? [];
    list.push({ id: row.id, name: row.name, city: row.city });
    branchesByUser.set(row.user_id, list);
  }
  return rows.map((row) => ({
    user_id: row.user_id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.member_role,
    platform_role: row.platform_role,
    branches: branchesByUser.get(row.user_id) ?? [],
    created_at: row.created_at,
  }));
}

/**
 * Validate a branch_ids payload: an array of branch ids that all
 * belong to MY agency. Absent means "no branches" on creation and
 * is refused on PATCH (the caller decides). Duplicates collapse.
 */
async function validateBranchIds(db, agencyId, raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.some((id) => !isUuid(id))) {
    throw new ApiError(400, "Succursales invalides.");
  }
  const branchIds = [...new Set(raw)];
  if (branchIds.length === 0) return branchIds;
  const placeholders = branchIds.map((_, i) => `$${i + 2}`).join(", ");
  const { rows } = await db.query(
    `select id from branches
     where agency_id = $1 and id in (${placeholders})`,
    [agencyId, ...branchIds],
  );
  if (rows.length !== branchIds.length) {
    throw new ApiError(
      400,
      "Une des succursales choisies n'appartient pas à votre agence.",
    );
  }
  return branchIds;
}

async function replaceAgentBranches(tx, userId, branchIds) {
  await tx.query("delete from agent_branches where user_id = $1", [userId]);
  for (const branchId of branchIds) {
    await tx.query(
      "insert into agent_branches (user_id, branch_id) values ($1, $2)",
      [userId, branchId],
    );
  }
}

// ---------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------

const CATEGORY_SELECT = `
  select c.id, c.agency_id, c.name,
         (select count(*)::int from vehicles v
           where v.category_id = c.id and v.deleted_at is null)
           as vehicles_count
  from categories c
`;

function toCategory(row) {
  return {
    id: row.id,
    agency_id: row.agency_id,
    name: row.name,
    vehicles_count: row.vehicles_count,
  };
}

async function loadOwnCategory(db, agencyId, categoryId) {
  if (!isUuid(categoryId)) {
    throw new ApiError(404, "Catégorie introuvable.");
  }
  const { rows } = await db.query(
    `${CATEGORY_SELECT} where c.id = $1 and c.agency_id = $2`,
    [categoryId, agencyId],
  );
  if (rows.length === 0) {
    // Another agency's category: do not reveal it exists.
    throw new ApiError(404, "Catégorie introuvable.");
  }
  return rows[0];
}

function validateCategoryName(raw) {
  const name = requireText(raw, "Indiquez le nom de la catégorie.");
  if (name.length > 60) {
    throw new ApiError(400, "Le nom de catégorie est trop long (60 caractères maximum).");
  }
  return name;
}

const CATEGORY_NAME_CONFLICT = new ApiError(
  409,
  "Une catégorie de votre agence porte déjà ce nom.",
);

/** Duplicate name inside MY agency (case-insensitive) -> 409. */
async function checkCategoryNameFree(db, agencyId, name, excludeId = null) {
  const { rows } = await db.query(
    `select id from categories
     where agency_id = $1 and lower(name) = lower($2)
       and ($3::uuid is null or id <> $3)`,
    [agencyId, name, excludeId],
  );
  if (rows.length > 0) throw CATEGORY_NAME_CONFLICT;
}

function isCategoryNameConflict(error) {
  return (
    error.code === "23505" &&
    String(error.constraint ?? error.message).includes("categories")
  );
}

export function createAgenceGestionRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // -------------------------------------------------------------------
  // Team (owner-only, reads included)
  // -------------------------------------------------------------------

  // GET /api/agences/equipe — owner + agents with branch assignments.
  router.get(
    "/equipe",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      res.json({ members: await loadMembers(db, agencyId) });
    }),
  );

  // POST /api/agences/equipe { email, branch_ids? } — add an
  // existing client account as agent of MY agency.
  router.post(
    "/equipe",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const body = req.body ?? {};
      const email = validateEmail(cleanEmail(body.email));
      const branchIds = await validateBranchIds(db, agencyId, body.branch_ids);

      const found = await db.query(
        "select id, role from users where lower(email) = $1",
        [email],
      );
      if (found.rows.length === 0) {
        throw new ApiError(
          404,
          "Aucun compte Sayara avec cet e-mail. La personne doit d'abord créer un compte client.",
        );
      }
      const candidate = found.rows[0];

      const membership = await db.query(
        "select agency_id from agency_members where user_id = $1",
        [candidate.id],
      );
      if (membership.rows.length > 0) {
        throw new ApiError(
          409,
          membership.rows[0].agency_id === agencyId
            ? "Cette personne fait déjà partie de votre agence."
            : "Cette personne appartient déjà à une autre agence.",
        );
      }
      if (candidate.role !== "client") {
        throw new ApiError(
          409,
          "Seul un compte client sans agence peut devenir agent.",
        );
      }

      await db.transaction(async (tx) => {
        // Re-check inside the transaction: two owners (or two tabs)
        // adding the same person at once must not double-promote.
        const again = await tx.query(
          `select u.role,
                  exists (select 1 from agency_members m
                          where m.user_id = u.id) as is_member
           from users u where u.id = $1 for update of u`,
          [candidate.id],
        );
        if (again.rows[0].is_member || again.rows[0].role !== "client") {
          throw new ApiError(
            409,
            "Cette personne ne peut plus être ajoutée comme agent.",
          );
        }
        await tx.query(
          "insert into agency_members (agency_id, user_id, role) values ($1, $2, 'agent')",
          [agencyId, candidate.id],
        );
        await tx.query("update users set role = 'agent' where id = $1", [
          candidate.id,
        ]);
        await replaceAgentBranches(tx, candidate.id, branchIds);
        await audit(tx, {
          agencyId,
          actorId: req.user.id,
          action: "team.member_added",
          entity: "agency_member",
          entityId: candidate.id,
        });
      });

      const members = await loadMembers(db, agencyId);
      const member = members.find((m) => m.user_id === candidate.id);
      res.status(201).json({ member });
    }),
  );

  // PATCH /api/agences/equipe/:userId { branch_ids } — replace an
  // agent's branch assignments.
  router.patch(
    "/equipe/:userId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      if (!isUuid(req.params.userId)) {
        throw new ApiError(404, "Membre introuvable.");
      }
      const { rows } = await db.query(
        `select role from agency_members
         where agency_id = $1 and user_id = $2`,
        [agencyId, req.params.userId],
      );
      if (rows.length === 0) {
        throw new ApiError(404, "Membre introuvable.");
      }
      if (rows[0].role !== "agent") {
        throw new ApiError(
          409,
          "Le propriétaire n'est rattaché à aucune succursale en particulier.",
        );
      }
      if ((req.body ?? {}).branch_ids === undefined) {
        throw new ApiError(400, "Indiquez les succursales de cet agent.");
      }
      const branchIds = await validateBranchIds(
        db,
        agencyId,
        req.body.branch_ids,
      );

      await db.transaction(async (tx) => {
        await replaceAgentBranches(tx, req.params.userId, branchIds);
        await audit(tx, {
          agencyId,
          actorId: req.user.id,
          action: "team.branches_updated",
          entity: "agency_member",
          entityId: req.params.userId,
        });
      });

      const members = await loadMembers(db, agencyId);
      res.json({
        member: members.find((m) => m.user_id === req.params.userId),
      });
    }),
  );

  // DELETE /api/agences/equipe/:userId — remove an agent. Their
  // branch assignments are cleared and, with no other membership,
  // their platform role returns to client.
  router.delete(
    "/equipe/:userId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      if (!isUuid(req.params.userId)) {
        throw new ApiError(404, "Membre introuvable.");
      }
      if (req.params.userId === req.user.id) {
        throw new ApiError(
          409,
          "Vous ne pouvez pas vous retirer de votre propre agence.",
        );
      }
      const { rows } = await db.query(
        `select role from agency_members
         where agency_id = $1 and user_id = $2`,
        [agencyId, req.params.userId],
      );
      if (rows.length === 0) {
        throw new ApiError(404, "Membre introuvable.");
      }
      if (rows[0].role !== "agent") {
        throw new ApiError(
          409,
          "Le propriétaire de l'agence ne peut pas être retiré de l'équipe.",
        );
      }

      await db.transaction(async (tx) => {
        await audit(tx, {
          agencyId,
          actorId: req.user.id,
          action: "team.member_removed",
          entity: "agency_member",
          entityId: req.params.userId,
        });
        await tx.query("delete from agent_branches where user_id = $1", [
          req.params.userId,
        ]);
        await tx.query(
          "delete from agency_members where agency_id = $1 and user_id = $2",
          [agencyId, req.params.userId],
        );
        // Demote only when no membership remains anywhere and the
        // platform role is still agent (never touch an owner/admin).
        await tx.query(
          `update users set role = 'client'
           where id = $1 and role = 'agent'
             and not exists (
               select 1 from agency_members where user_id = $1
             )`,
          [req.params.userId],
        );
      });

      res.json({ removed: true, user_id: req.params.userId });
    }),
  );

  // -------------------------------------------------------------------
  // Categories (read: any member; write: owner-only)
  // -------------------------------------------------------------------

  // GET /api/agences/categories — my categories with vehicle counts.
  router.get(
    "/categories",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyMember(req);
      const { rows } = await db.query(
        `${CATEGORY_SELECT} where c.agency_id = $1 order by c.name`,
        [agencyId],
      );
      res.json({ categories: rows.map(toCategory) });
    }),
  );

  // POST /api/agences/categories { name }
  router.post(
    "/categories",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const name = validateCategoryName((req.body ?? {}).name);
      await checkCategoryNameFree(db, agencyId, name);

      let createdId;
      try {
        createdId = await db.transaction(async (tx) => {
          const inserted = await tx.query(
            "insert into categories (agency_id, name) values ($1, $2) returning id",
            [agencyId, name],
          );
          const id = inserted.rows[0].id;
          await audit(tx, {
            agencyId,
            actorId: req.user.id,
            action: "category.created",
            entity: "category",
            entityId: id,
          });
          return id;
        });
      } catch (error) {
        if (isCategoryNameConflict(error)) throw CATEGORY_NAME_CONFLICT;
        throw error;
      }
      const category = await loadOwnCategory(db, agencyId, createdId);
      res.status(201).json({ category: toCategory(category) });
    }),
  );

  // PATCH /api/agences/categories/:id { name } — rename. The public
  // catalogue joins the name live, so the filter follows at once.
  router.patch(
    "/categories/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const current = await loadOwnCategory(db, agencyId, req.params.id);
      const name = validateCategoryName((req.body ?? {}).name);
      await checkCategoryNameFree(db, agencyId, name, current.id);

      try {
        await db.transaction(async (tx) => {
          await tx.query(
            "update categories set name = $2 where id = $1 and agency_id = $3",
            [current.id, name, agencyId],
          );
          await audit(tx, {
            agencyId,
            actorId: req.user.id,
            action: "category.updated",
            entity: "category",
            entityId: current.id,
          });
        });
      } catch (error) {
        if (isCategoryNameConflict(error)) throw CATEGORY_NAME_CONFLICT;
        throw error;
      }
      const category = await loadOwnCategory(db, agencyId, current.id);
      res.json({ category: toCategory(category) });
    }),
  );

  // DELETE /api/agences/categories/:id — refused while a vehicle
  // uses it: reassign the vehicles first, nothing detaches silently.
  router.delete(
    "/categories/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const current = await loadOwnCategory(db, agencyId, req.params.id);
      if (current.vehicles_count > 0) {
        throw new ApiError(
          409,
          `Cette catégorie est encore utilisée par ${current.vehicles_count} véhicule(s) : changez leur catégorie avant de la supprimer.`,
        );
      }

      await db.transaction(async (tx) => {
        await audit(tx, {
          agencyId,
          actorId: req.user.id,
          action: "category.deleted",
          entity: "category",
          entityId: current.id,
        });
        await tx.query(
          "delete from categories where id = $1 and agency_id = $2",
          [current.id, agencyId],
        );
      });
      res.json({ deleted: true, id: current.id });
    }),
  );

  // -------------------------------------------------------------------
  // Agency profile (owner-only write)
  // -------------------------------------------------------------------

  // PATCH /api/agences/moi { name?, city? } — the slug is the stable
  // public identifier and never changes with the display name.
  router.patch(
    "/moi",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const body = req.body ?? {};
      if (body.name === undefined && body.city === undefined) {
        throw new ApiError(400, "Aucune modification à enregistrer.");
      }
      const current = await db.query(
        `select id, name, slug, city, status, currency, created_at
         from agencies where id = $1 and deleted_at is null`,
        [agencyId],
      );
      if (current.rows.length === 0) {
        throw new ApiError(404, "Aucune agence rattachée à votre compte.");
      }
      const name =
        body.name === undefined
          ? current.rows[0].name
          : requireText(body.name, "Indiquez le nom de l'agence.");
      const city =
        body.city === undefined
          ? current.rows[0].city
          : requireText(body.city, "Indiquez la ville de l'agence.");
      if (name.length > 80 || city.length > 80) {
        throw new ApiError(400, "Nom ou ville trop long (80 caractères maximum).");
      }

      const agency = await db.transaction(async (tx) => {
        const updated = await tx.query(
          `update agencies set name = $2, city = $3
           where id = $1 and deleted_at is null
           returning id, name, slug, city, status, currency, created_at`,
          [agencyId, name, city],
        );
        await audit(tx, {
          agencyId,
          actorId: req.user.id,
          action: "agency.updated",
          entity: "agency",
          entityId: agencyId,
        });
        return updated.rows[0];
      });

      res.json({ agency, member_role: req.user.member_role });
    }),
  );

  return router;
}
