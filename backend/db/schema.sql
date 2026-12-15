-- =====================================================================
-- Sayara - PostgreSQL schema for the Express API
-- =====================================================================
-- Multi-tenant model: every business row carries agency_id. Clients are
-- cross-agency (one account; a reservation links client + agency +
-- vehicle). Tenant isolation is enforced by the Express API: the
-- agency scope always comes from the signed-in user's membership in
-- the database, never from a value sent by the browser.
--
-- Apply on a FRESH database with: npm run db:init
-- (backend/scripts/init-db.js runs this file, then seed.sql).
-- =====================================================================

-- Needed for the anti-overlap exclusion constraint (uuid + time range).
create extension if not exists btree_gist;
-- gen_random_uuid() is built into PostgreSQL 13+.

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type user_role as enum ('client', 'agency_owner', 'agent', 'super_admin');
create type agency_status as enum ('pending', 'approved', 'suspended');
create type member_role as enum ('owner', 'agent');
create type vehicle_status as enum ('active', 'maintenance', 'out_of_service');
create type reservation_status as enum (
  'pending', 'confirmed', 'in_progress', 'completed',
  'rejected', 'cancelled_client', 'cancelled_agency', 'expired', 'no_show'
);
create type payment_status as enum ('unpaid', 'deposit_paid', 'paid', 'refunded');
create type payment_method as enum ('cash', 'bank_transfer', 'card_on_site');
create type vehicle_document_type as enum ('insurance', 'technical_inspection', 'registration');
create type client_document_type as enum ('license', 'id_card');
create type document_review_status as enum ('pending', 'approved', 'rejected');
create type inspection_type as enum ('pickup', 'return');

-- ---------------------------------------------------------------------
-- Identity and tenants
-- ---------------------------------------------------------------------

-- One row per account. The password is only ever stored as a bcrypt
-- hash (see backend/src/routes/auth.js). users.role is the platform
-- role; what a user may do inside an agency comes from agency_members.
create table users (
  id uuid primary key default gen_random_uuid(),
  full_name text not null default '',
  email text not null,
  password_hash text not null,
  phone text,
  role user_role not null default 'client',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- E-mails are unique whatever their case: A@x.ma and a@x.ma are one
-- account. The API also lower-cases e-mails before storing them.
create unique index users_email_unique on users (lower(email));

create table agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  city text not null,
  status agency_status not null default 'pending',
  currency text not null default 'MAD' check (char_length(currency) = 3),
  language text not null default 'fr',
  timezone text not null default 'Africa/Casablanca',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  name text not null,
  city text not null,
  address text,
  phone text,
  created_at timestamptz not null default now(),
  unique (agency_id, name)
);

create table agency_members (
  agency_id uuid not null references agencies (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role member_role not null,
  created_at timestamptz not null default now(),
  primary key (agency_id, user_id)
);

-- Junction table (not an array column): which branches an agent works at.
create table agent_branches (
  user_id uuid not null references users (id) on delete cascade,
  branch_id uuid not null references branches (id) on delete cascade,
  primary key (user_id, branch_id)
);

create table agency_settings (
  agency_id uuid primary key references agencies (id) on delete cascade,
  deposit_default numeric(12, 2) not null default 5000 check (deposit_default >= 0),
  min_driver_age int not null default 21 check (min_driver_age between 18 and 99),
  min_license_years int not null default 2 check (min_license_years >= 0),
  cancellation_free_hours int not null default 48 check (cancellation_free_hours >= 0),
  included_km_per_day int not null default 250 check (included_km_per_day >= 0),
  extra_km_price numeric(10, 2) not null default 2 check (extra_km_price >= 0),
  buffer_minutes int not null default 120 check (buffer_minutes >= 0),
  hold_expiry_hours int not null default 24 check (hold_expiry_hours > 0),
  auto_confirm boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------
create table categories (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  name text not null,
  unique (agency_id, name)
);

-- NOTE: there is no 'reserved' / 'in_rental' vehicle status. That state
-- is derived from reservations and dates, so it can never drift.
create table vehicles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  branch_id uuid references branches (id) on delete set null,
  category_id uuid references categories (id) on delete set null,
  brand text not null,
  model text not null,
  year int not null check (year between 1990 and 2100),
  plate_number text not null,
  transmission text not null check (transmission in ('manual', 'automatic')),
  fuel text not null check (fuel in ('petrol', 'diesel', 'hybrid', 'electric')),
  seats int not null default 5 check (seats between 2 and 12),
  mileage_km int not null default 0 check (mileage_km >= 0),
  -- Primary photo: an http(s) URL set by the agency, a same-origin
  -- local path (/cars/... seeded photos, docs/PHOTO-CREDITS.md) or an
  -- uploaded image stored as a data URI (mirrored from the primary
  -- vehicle_photos row by the API). Null = hand-drawn silhouette.
  photo_url text constraint vehicles_photo_url_format check (
    photo_url is null
    or photo_url ~ '^https?://'
    or photo_url ~ '^/([^/[:space:]][^[:space:]]*)?$'
    or photo_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
  ),
  daily_price numeric(12, 2) not null check (daily_price > 0),
  deposit numeric(12, 2) not null default 0 check (deposit >= 0),
  status vehicle_status not null default 'active',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- A plate is unique inside one agency; a soft-deleted vehicle frees it.
create unique index vehicles_plate_unique_per_agency
  on vehicles (agency_id, plate_number)
  where deleted_at is null;

-- Uploaded gallery photos, stored as data URIs (no external storage
-- provider in this scope; API caps: 8 per vehicle, 600 KB each).
-- At most one primary per vehicle; the API mirrors the primary into
-- vehicles.photo_url so list payloads carry only the primary photo.
create table vehicle_photos (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  storage_path text not null
    constraint vehicle_photos_storage_format
    check (storage_path ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'),
  sort_order int not null default 0
    constraint vehicle_photos_sort_order_nonneg check (sort_order >= 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index vehicle_photos_one_primary
  on vehicle_photos (vehicle_id) where is_primary;
create index idx_vehicle_photos_vehicle
  on vehicle_photos (vehicle_id, sort_order);

-- storage_path is nullable: the seed records expiry dates before any
-- file upload exists.
create table vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  type vehicle_document_type not null,
  expires_at date not null,
  storage_path text,
  created_at timestamptz not null default now(),
  unique (vehicle_id, type)
);

create table maintenance_blocks (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '',
  cost numeric(12, 2) check (cost is null or cost >= 0),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Completed maintenance history (v1.1): work actually done (vidange,
-- brakes, tyres...), as opposed to maintenance_blocks above, which
-- are FUTURE unavailability periods. A record never hides a vehicle
-- from the catalogue; next_due_km / next_due_date only feed the
-- agency due alerts (<= 1 000 km or <= 30 days, or overdue), and
-- only the latest record of each type per vehicle can alert.
create table maintenance_records (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  service_date date not null,
  type text not null constraint maintenance_records_type_check check (
    type in ('oil_change', 'brakes', 'tires', 'battery',
             'suspension', 'engine', 'other')
  ),
  odometer_km int not null
    constraint maintenance_records_odometer_check
    check (odometer_km between 0 and 2000000),
  provider text not null default '',
  cost numeric(12, 2)
    constraint maintenance_records_cost_check
    check (cost is null or cost >= 0),
  notes text not null default '',
  next_due_km int
    constraint maintenance_records_next_due_km_check
    check (next_due_km is null
           or (next_due_km > odometer_km and next_due_km <= 2000000)),
  next_due_date date
    constraint maintenance_records_next_due_date_check
    check (next_due_date is null or next_due_date > service_date),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_maintenance_records_vehicle
  on maintenance_records (vehicle_id, type, service_date desc);

-- ---------------------------------------------------------------------
-- Clients and reservations
-- ---------------------------------------------------------------------
create table client_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references users (id) on delete cascade,
  type client_document_type not null,
  storage_path text not null,
  status document_review_status not null default 'pending',
  reviewed_by_agency_id uuid references agencies (id) on delete set null,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, type)
);

create table reservations (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  vehicle_id uuid not null references vehicles (id) on delete restrict,
  client_id uuid not null references users (id) on delete restrict,
  pickup_branch_id uuid references branches (id) on delete set null,
  return_branch_id uuid references branches (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status reservation_status not null default 'pending',
  -- Prices are snapshotted at booking time: changing a vehicle price
  -- later must never rewrite an existing reservation.
  daily_price_snapshot numeric(12, 2) not null check (daily_price_snapshot > 0),
  options_total numeric(12, 2) not null default 0 check (options_total >= 0),
  total_price numeric(12, 2) not null check (total_price >= 0),
  deposit numeric(12, 2) not null default 0 check (deposit >= 0),
  payment_status payment_status not null default 'unpaid',
  hold_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- THE anti-overlap guarantee: the same vehicle can never hold two
  -- active reservations whose periods overlap, even if both requests
  -- arrive at the same millisecond. Enforced by Postgres itself.
  constraint reservations_no_overlap
    exclude using gist (
      vehicle_id with =,
      tstzrange(starts_at, ends_at) with &&
    )
    where (status in ('pending', 'confirmed', 'in_progress'))
);

create table reservation_options (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references reservations (id) on delete cascade,
  name text not null,
  price numeric(12, 2) not null check (price >= 0)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  reservation_id uuid not null references reservations (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  method payment_method not null,
  status payment_status not null default 'paid',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table inspections (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references reservations (id) on delete cascade,
  type inspection_type not null,
  odometer_km int check (odometer_km is null or odometer_km >= 0),
  fuel_level text check (fuel_level is null or fuel_level in ('empty', 'quarter', 'half', 'three_quarters', 'full')),
  notes text not null default '',
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (reservation_id, type)
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid references agencies (id) on delete cascade,
  actor_id uuid references users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  created_at timestamptz not null default now()
);

-- Indexes for the lookups the API does constantly.
create index idx_branches_agency on branches (agency_id);
create index idx_members_user on agency_members (user_id);
create index idx_vehicles_agency on vehicles (agency_id) where deleted_at is null;
create index idx_reservations_agency on reservations (agency_id, starts_at);
create index idx_reservations_client on reservations (client_id, starts_at);
create index idx_reservations_vehicle on reservations (vehicle_id, starts_at);
create index idx_maintenance_vehicle_period
  on maintenance_blocks (vehicle_id, starts_at, ends_at);
create index idx_payments_agency on payments (agency_id);
create index idx_audit_agency on audit_logs (agency_id, created_at);

-- ---------------------------------------------------------------------
-- Functions and triggers kept in the database on purpose:
-- money and overlap rules must hold even if API code has a bug.
-- ---------------------------------------------------------------------

-- Expire pending holds whose deadline passed, freeing the vehicle.
create or replace function expire_reservation_holds()
returns int
language plpgsql
as $$
declare
  v_count int;
begin
  update reservations
  set status = 'expired'
  where status = 'pending'
    and hold_expires_at is not null
    and hold_expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_users_updated_at before update on users
  for each row execute function set_updated_at();
create trigger trg_agencies_updated_at before update on agencies
  for each row execute function set_updated_at();
create trigger trg_settings_updated_at before update on agency_settings
  for each row execute function set_updated_at();
create trigger trg_vehicles_updated_at before update on vehicles
  for each row execute function set_updated_at();
create trigger trg_client_documents_updated_at before update on client_documents
  for each row execute function set_updated_at();
create trigger trg_reservations_updated_at before update on reservations
  for each row execute function set_updated_at();
create trigger trg_maintenance_records_updated_at
  before update on maintenance_records
  for each row execute function set_updated_at();

-- Server-side pricing: whatever price a caller sends is overwritten
-- from the vehicle row, so a client can never book at a price they
-- invented. (The Phase 4 booking endpoint will add buffer checks and
-- option pricing on top of this same guarantee.)
create or replace function prepare_reservation()
returns trigger
language plpgsql
as $$
declare
  v_vehicle vehicles%rowtype;
  v_hold_hours int;
  v_days int;
begin
  select * into v_vehicle from vehicles where id = new.vehicle_id;
  if not found then
    raise exception 'vehicle not found';
  end if;
  if v_vehicle.agency_id <> new.agency_id then
    raise exception 'vehicle does not belong to this agency';
  end if;
  if v_vehicle.deleted_at is not null or not v_vehicle.published
     or v_vehicle.status <> 'active' then
    raise exception 'vehicle is not bookable';
  end if;
  if not exists (
    select 1 from agencies
    where id = new.agency_id and status = 'approved' and deleted_at is null
  ) then
    raise exception 'agency is not approved';
  end if;
  if exists (
    select 1 from vehicle_documents
    where vehicle_id = new.vehicle_id
      and type in ('insurance', 'technical_inspection')
      and expires_at < new.ends_at::date
  ) then
    raise exception 'vehicle insurance or technical inspection expires before return';
  end if;
  if exists (
    select 1 from maintenance_blocks
    where vehicle_id = new.vehicle_id
      and tstzrange(starts_at, ends_at) && tstzrange(new.starts_at, new.ends_at)
  ) then
    raise exception 'vehicle is in maintenance during this period';
  end if;

  v_days := greatest(1, ceil(extract(epoch from (new.ends_at - new.starts_at)) / 86400)::int);
  new.daily_price_snapshot := v_vehicle.daily_price;
  new.deposit := v_vehicle.deposit;
  new.options_total := 0;
  new.total_price := v_days * v_vehicle.daily_price;

  if new.status = 'pending' then
    select hold_expiry_hours into v_hold_hours
    from agency_settings where agency_id = new.agency_id;
    new.hold_expires_at := now() + make_interval(hours => coalesce(v_hold_hours, 24));
  end if;
  return new;
end;
$$;

create trigger trg_prepare_reservation before insert on reservations
  for each row execute function prepare_reservation();

-- Keep options_total / total_price in sync when options change.
create or replace function recalculate_reservation_total()
returns trigger
language plpgsql
as $$
declare
  v_reservation_id uuid := coalesce(new.reservation_id, old.reservation_id);
  v_options numeric(12, 2);
  v_days int;
begin
  select coalesce(sum(price), 0) into v_options
  from reservation_options where reservation_id = v_reservation_id;

  select greatest(1, ceil(extract(epoch from (ends_at - starts_at)) / 86400)::int)
  into v_days
  from reservations where id = v_reservation_id;

  update reservations
  set options_total = v_options,
      total_price = v_days * daily_price_snapshot + v_options
  where id = v_reservation_id;

  return coalesce(new, old);
end;
$$;

create trigger trg_recalculate_total
  after insert or update or delete on reservation_options
  for each row execute function recalculate_reservation_total();

-- Reservation identity and money snapshot are immutable after creation.
create or replace function guard_reservation_update()
returns trigger
language plpgsql
as $$
begin
  if new.agency_id <> old.agency_id
     or new.vehicle_id <> old.vehicle_id
     or new.client_id <> old.client_id
     or new.daily_price_snapshot <> old.daily_price_snapshot
     or new.deposit <> old.deposit then
    raise exception 'reservation identity and price snapshot are immutable';
  end if;
  return new;
end;
$$;

create trigger trg_guard_reservation_update before update on reservations
  for each row execute function guard_reservation_update();

-- A vehicle can never be moved to another agency.
create or replace function guard_vehicle_agency_change()
returns trigger
language plpgsql
as $$
begin
  if new.agency_id <> old.agency_id then
    raise exception 'a vehicle cannot move to another agency';
  end if;
  return new;
end;
$$;

create trigger trg_guard_vehicle_agency before update on vehicles
  for each row execute function guard_vehicle_agency_change();

-- ---------------------------------------------------------------------
-- Public catalogue view (used by the API for vehicle detail).
-- Approved agency, published + active vehicle, documents in date,
-- no plate number, no client data, no document paths.
-- ---------------------------------------------------------------------
create view public_vehicles as
select
  v.id as vehicle_id,
  v.agency_id,
  a.name as agency_name,
  a.slug as agency_slug,
  a.currency,
  b.id as branch_id,
  b.name as branch_name,
  coalesce(b.city, a.city) as city,
  c.name as category_name,
  v.brand,
  v.model,
  v.year,
  v.mileage_km,
  v.photo_url,
  v.transmission,
  v.fuel,
  v.seats,
  v.daily_price,
  v.deposit,
  coalesce(s.included_km_per_day, 250) as included_km_per_day,
  coalesce(s.extra_km_price, 2) as extra_km_price,
  coalesce(s.min_driver_age, 21) as min_driver_age,
  coalesce(s.min_license_years, 2) as min_license_years,
  coalesce(s.cancellation_free_hours, 48) as cancellation_free_hours,
  coalesce(s.auto_confirm, false) as auto_confirm
from vehicles v
join agencies a on a.id = v.agency_id
left join branches b on b.id = v.branch_id
left join categories c on c.id = v.category_id
left join agency_settings s on s.agency_id = v.agency_id
where v.published
  and v.status = 'active'
  and v.deleted_at is null
  and a.status = 'approved'
  and a.deleted_at is null
  and exists (
    select 1 from vehicle_documents d
    where d.vehicle_id = v.id
      and d.type = 'insurance'
      and d.expires_at >= current_date
  )
  and exists (
    select 1 from vehicle_documents d
    where d.vehicle_id = v.id
      and d.type = 'technical_inspection'
      and d.expires_at >= current_date
  );

comment on view public_vehicles is
  'Public catalogue. Plate numbers are intentionally NOT exposed.';
