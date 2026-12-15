-- =====================================================================
-- v1.1 migration (vehicle photos + maintenance history), applied by
-- backend/scripts/init-db.js
-- on EVERY run (fresh or existing database). Idempotent, deletes
-- nothing:
--   1. vehicles.photo_url may now be an http(s) URL, a same-origin
--      local path (/cars/... seeded photos) or an uploaded image as a
--      data URI (data:image/jpeg|png|webp;base64,...).
--   2. vehicle_photos gains is_primary / created_at; at most one
--      primary photo per vehicle (partial unique index). The primary
--      gallery photo is mirrored into vehicles.photo_url by the API,
--      so catalogue list payloads only ever carry the primary photo.
--   3. The 15 seeded vehicles get their local photo ONLY where
--      photo_url is still null/empty: a photo an agency set itself
--      (URL or upload) is never overwritten. Re-running is a no-op.
--   5. maintenance_records: completed maintenance history with
--      next-due km/date (created if missing).
-- Photo credits: docs/PHOTO-CREDITS.md.
-- =====================================================================

-- 1. Relax the photo_url check. The old constraint was created inline
--    (auto-named), so drop every check constraint on vehicles that
--    mentions photo_url, then add the named v1.1 one.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'vehicles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%photo_url%'
  loop
    execute format('alter table vehicles drop constraint %I', c.conname);
  end loop;
end $$;

-- 2. Gallery table: uploaded photos stored as data URIs in
--    storage_path (no external storage provider in this portfolio
--    scope; the API caps each photo at 600 KB and 8 per vehicle).
alter table vehicle_photos
  add column if not exists is_primary boolean not null default false;
alter table vehicle_photos
  add column if not exists created_at timestamptz not null default now();

alter table vehicle_photos
  drop constraint if exists vehicle_photos_storage_format;
alter table vehicle_photos
  add constraint vehicle_photos_storage_format check (
    storage_path ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
  );
alter table vehicle_photos
  drop constraint if exists vehicle_photos_sort_order_nonneg;
alter table vehicle_photos
  add constraint vehicle_photos_sort_order_nonneg check (sort_order >= 0);

create unique index if not exists vehicle_photos_one_primary
  on vehicle_photos (vehicle_id) where is_primary;
create index if not exists idx_vehicle_photos_vehicle
  on vehicle_photos (vehicle_id, sort_order);

-- 3. Seeded photos (same-origin files in public/cars/, credited in
--    docs/PHOTO-CREDITS.md). Only where the agency has not set its
--    own photo yet.
update vehicles v
set photo_url = seed.photo_url
from (values
  ('10000000-0000-4000-8000-000000000001'::uuid, '/cars/dacia-logan.webp'),
  ('10000000-0000-4000-8000-000000000002'::uuid, '/cars/renault-clio.webp'),
  ('10000000-0000-4000-8000-000000000003'::uuid, '/cars/hyundai-accent.webp'),
  ('10000000-0000-4000-8000-000000000004'::uuid, '/cars/dacia-duster.webp'),
  ('10000000-0000-4000-8000-000000000005'::uuid, '/cars/vw-t-roc.webp'),
  ('10000000-0000-4000-8000-000000000006'::uuid, '/cars/kia-picanto.webp'),
  ('10000000-0000-4000-8000-000000000007'::uuid, '/cars/dacia-sandero.webp'),
  ('10000000-0000-4000-8000-000000000008'::uuid, '/cars/hyundai-tucson.webp'),
  ('10000000-0000-4000-8000-000000000009'::uuid, '/cars/toyota-rav4.webp'),
  ('10000000-0000-4000-8000-000000000010'::uuid, '/cars/peugeot-208.webp'),
  ('10000000-0000-4000-8000-000000000011'::uuid, '/cars/toyota-corolla.webp'),
  ('10000000-0000-4000-8000-000000000012'::uuid, '/cars/vw-golf.webp'),
  ('10000000-0000-4000-8000-000000000013'::uuid, '/cars/mercedes-classe-c.webp'),
  ('10000000-0000-4000-8000-000000000014'::uuid, '/cars/range-rover-evoque.webp'),
  ('10000000-0000-4000-8000-000000000015'::uuid, '/cars/dacia-jogger.webp')
) as seed(id, photo_url)
where v.id = seed.id
  and (v.photo_url is null or btrim(v.photo_url) = '');

-- 4. Only now add the relaxed check: backfill above already filled
--    empty seeded photos, and any other empty value becomes null
--    ("no photo") so the constraint can never fail on legacy rows.
update vehicles set photo_url = null
where photo_url is not null and btrim(photo_url) = '';

alter table vehicles
  add constraint vehicles_photo_url_format check (
    photo_url is null
    or photo_url ~ '^https?://'
    or photo_url ~ '^/([^/[:space:]][^[:space:]]*)?$'
    or photo_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
  );


-- 5. Maintenance history (completed work: vidange, brakes, tyres...)
--    with next-due by km and/or date. Separate from
--    maintenance_blocks (future unavailability): a record never
--    hides a vehicle, it only feeds the due alerts. Same definition
--    as schema.sql; "if not exists" keeps re-runs and fresh
--    databases (schema already created it) as no-ops.
create table if not exists maintenance_records (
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

create index if not exists idx_maintenance_records_vehicle
  on maintenance_records (vehicle_id, type, service_date desc);

-- updated_at trigger (set_updated_at exists since the first schema;
-- recreated here so an old database missing it still converges).
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_maintenance_records_updated_at
  on maintenance_records;
create trigger trg_maintenance_records_updated_at
  before update on maintenance_records
  for each row execute function set_updated_at();
