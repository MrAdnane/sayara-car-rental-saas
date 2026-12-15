-- =====================================================================
-- Demo seed: 3 fictional Moroccan agencies, 15 vehicles.
-- All names, plates and prices are invented demo data - no real agency,
-- no real person. Safe to re-run: fixed UUIDs + ON CONFLICT DO NOTHING.
--
-- No user accounts here: demo accounts are created by
-- backend/scripts/create-demo-users.js (passwords from the environment).
-- Seeded vehicles carry a real photo of the same model/generation,
-- served same-origin from public/cars/ (Wikimedia Commons, credited
-- in docs/PHOTO-CREDITS.md). Agencies can replace it with their own
-- uploaded gallery or a photo URL from their fleet screen; the v1.1
-- migration backfills these paths on existing databases only where
-- photo_url is still empty, never over an agency's own photo.
-- Vehicle documents have expiry dates only; storage_path stays null
-- until real uploads exist.
-- =====================================================================

insert into agencies (id, name, slug, city, status, currency, language, timezone) values
  ('a0000000-0000-4000-8000-000000000001', 'Casa Wheels Location', 'casa-wheels', 'Casablanca', 'approved', 'MAD', 'fr', 'Africa/Casablanca'),
  ('a0000000-0000-4000-8000-000000000002', 'Sahara Drive Location', 'sahara-drive', 'Agadir', 'approved', 'MAD', 'fr', 'Africa/Casablanca'),
  ('a0000000-0000-4000-8000-000000000003', 'Medina Rent Cars', 'medina-rent', 'Marrakech', 'approved', 'MAD', 'fr', 'Africa/Casablanca')
on conflict (id) do nothing;

-- Defaults: min age 21, licence 2 years, free cancellation 48h,
-- 250 km/day included, extra km 2 MAD, 120 min buffer between rentals
-- (enforced in catalogue search; booking endpoint in Phase 4),
-- pending holds expire after 24h.
insert into agency_settings
  (agency_id, deposit_default, min_driver_age, min_license_years,
   cancellation_free_hours, included_km_per_day, extra_km_price,
   buffer_minutes, hold_expiry_hours, auto_confirm) values
  ('a0000000-0000-4000-8000-000000000001', 5000, 21, 2, 48, 250, 2.00, 120, 24, false),
  ('a0000000-0000-4000-8000-000000000002', 5000, 21, 2, 48, 300, 1.50, 120, 24, true),
  ('a0000000-0000-4000-8000-000000000003', 8000, 23, 3, 72, 200, 3.00, 180, 12, false)
on conflict (agency_id) do nothing;

insert into branches (id, agency_id, name, city, address, phone) values
  ('30000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Casa Wheels - Centre', 'Casablanca', 'Boulevard Mohammed V (adresse fictive)', '+212600000001'),
  ('30000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Casa Wheels - Aeroport', 'Casablanca', 'Aeroport Mohammed V (adresse fictive)', '+212600000002'),
  ('30000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Sahara Drive - Marina', 'Agadir', 'Marina d''Agadir (adresse fictive)', '+212600000003'),
  ('30000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000003', 'Medina Rent - Gueliz', 'Marrakech', 'Avenue Mohammed V, Gueliz (adresse fictive)', '+212600000004')
on conflict (id) do nothing;

insert into categories (id, agency_id, name) values
  ('20000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Economique'),
  ('20000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Compacte'),
  ('20000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'SUV'),
  ('20000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'Economique'),
  ('20000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000002', 'SUV'),
  ('20000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000003', 'Compacte'),
  ('20000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000003', 'Prestige')
on conflict (id) do nothing;

-- Prices in MAD/day, deposits in MAD. Plates are fictional.
insert into vehicles
  (id, agency_id, branch_id, category_id, brand, model, year, plate_number,
   transmission, fuel, seats, mileage_km, photo_url, daily_price, deposit, status, published) values
  -- Casa Wheels, Casablanca
  ('10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Dacia', 'Logan', 2023, '48291-A-6', 'manual', 'diesel', 5, 68500, '/cars/dacia-logan.webp', 250, 5000, 'active', true),
  ('10000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Renault', 'Clio', 2024, '51734-B-6', 'manual', 'petrol', 5, 41200, '/cars/renault-clio.webp', 300, 6000, 'active', true),
  ('10000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Hyundai', 'Accent', 2023, '39012-A-6', 'automatic', 'petrol', 5, 53800, '/cars/hyundai-accent.webp', 320, 6000, 'active', true),
  ('10000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Dacia', 'Duster', 2024, '62458-C-6', 'manual', 'diesel', 5, 47100, '/cars/dacia-duster.webp', 450, 8000, 'active', true),
  ('10000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'Volkswagen', 'T-Roc', 2023, '70193-B-6', 'automatic', 'petrol', 5, 29600, '/cars/vw-t-roc.webp', 550, 10000, 'active', true),
  -- Sahara Drive, Agadir
  ('10000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004', 'Kia', 'Picanto', 2023, '21567-A-33', 'manual', 'petrol', 5, 72400, '/cars/kia-picanto.webp', 220, 4000, 'active', true),
  ('10000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004', 'Dacia', 'Sandero', 2024, '30842-B-33', 'manual', 'petrol', 5, 58900, '/cars/dacia-sandero.webp', 260, 5000, 'active', true),
  ('10000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', 'Hyundai', 'Tucson', 2024, '45901-C-33', 'automatic', 'diesel', 5, 36500, '/cars/hyundai-tucson.webp', 650, 10000, 'active', true),
  ('10000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', 'Toyota', 'RAV4', 2023, '51276-A-33', 'automatic', 'hybrid', 5, 33800, '/cars/toyota-rav4.webp', 700, 12000, 'active', true),
  ('10000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004', 'Peugeot', '208', 2024, '60318-B-33', 'manual', 'petrol', 5, 44700, '/cars/peugeot-208.webp', 320, 6000, 'active', true),
  -- Medina Rent, Marrakech
  ('10000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000006', 'Toyota', 'Corolla', 2024, '73452-A-26', 'automatic', 'hybrid', 5, 25100, '/cars/toyota-corolla.webp', 450, 8000, 'active', true),
  ('10000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000006', 'Volkswagen', 'Golf', 2023, '81964-B-26', 'automatic', 'petrol', 5, 38900, '/cars/vw-golf.webp', 500, 10000, 'active', true),
  ('10000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000007', 'Mercedes-Benz', 'Classe C', 2023, '90217-C-26', 'automatic', 'diesel', 5, 21400, '/cars/mercedes-classe-c.webp', 1200, 20000, 'active', true),
  ('10000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000007', 'Range Rover', 'Evoque', 2024, '14583-A-26', 'automatic', 'diesel', 5, 18700, '/cars/range-rover-evoque.webp', 1500, 25000, 'active', true),
  ('10000000-0000-4000-8000-000000000015', 'a0000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000006', 'Dacia', 'Jogger', 2024, '26749-B-26', 'manual', 'diesel', 7, 50200, '/cars/dacia-jogger.webp', 400, 7000, 'active', true)
on conflict (id) do nothing;

-- Insurance + technical inspection expiry dates in the future for every
-- seeded vehicle, so the public catalogue shows them. File paths stay
-- null until uploads exist.
insert into vehicle_documents (vehicle_id, type, expires_at)
select v.id, d.type, (current_date + d.days)
from vehicles v
cross join (values
  ('insurance'::vehicle_document_type, 300),
  ('technical_inspection'::vehicle_document_type, 240)
) as d(type, days)
where v.id::text like '10000000-%'
on conflict (vehicle_id, type) do nothing;
