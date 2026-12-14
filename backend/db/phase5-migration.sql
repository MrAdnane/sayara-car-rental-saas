-- =====================================================================
-- Phase 5 migration, applied by backend/scripts/init-db.js on EVERY
-- run (fresh or existing database). It is idempotent and never
-- deletes data: two columns are added if missing, then the public
-- catalogue view is rebuilt so it exposes mileage and photo_url.
-- Existing users, agencies, vehicles and reservations are preserved.
-- =====================================================================

alter table vehicles
  add column if not exists mileage_km int not null default 0
    check (mileage_km >= 0);

alter table vehicles
  add column if not exists photo_url text
    check (photo_url is null or photo_url ~ '^https?://');

drop view if exists public_vehicles;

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
