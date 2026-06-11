-- =============================================================================
-- seed.sql — DCA Construction ERP demo data (local development)
--
-- Creates 7 users (all roles), a 32-item material library, and a demo project
-- "Residency Block A — Pune" with 3 client-approved BOQs, 1 saved aggregation, and 1
-- published tender (2 submitted bids + 1 pending) so the Comparison Matrix is
-- demo-ready.
--
-- All demo accounts share the password:  Password123!
-- =============================================================================

-- =============================================================================
-- 1. AUTH USERS  (local dev: inserted directly into auth schema)
-- =============================================================================
insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, recovery_token, email_change, email_change_token_new)
values
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a1','authenticated','authenticated','admin@dca.com',                  crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"System Admin"}',     now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a2','authenticated','authenticated','sr.mehta@dca.com',               crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Rajiv Mehta"}',       now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a3','authenticated','authenticated','jr.sharma@dca.com',              crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Priya Sharma"}',      now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a4','authenticated','authenticated','client@sureshbuilders.com',      crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Suresh Patil"}',      now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a5','authenticated','authenticated','contractor1@patelconstruct.com', crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Patel Construction"}',now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a6','authenticated','authenticated','contractor2@kumarassoc.com',     crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Kumar Associates"}',  now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a7','authenticated','authenticated','contractor3@sharmainfra.com',    crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Sharma Infra"}',      now(), now(),'','','','')
on conflict (id) do nothing;

-- Email-provider identities (required for email/password login on recent Supabase).
insert into auth.identities
  (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), u.id, u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.id in (
  '00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2',
  '00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a4',
  '00000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a6',
  '00000000-0000-0000-0000-0000000000a7'
)
on conflict do nothing;

-- ============================================================================
-- 2. PROFILES
-- =============================================================================
insert into public.profiles (id, full_name, email, role, company_name, phone, is_active) values
  ('00000000-0000-0000-0000-0000000000a1','System Admin',       'admin@dca.com',                  'admin',        'Design Consultant Architect (DCA)','+91 90000 00001', true),
  ('00000000-0000-0000-0000-0000000000a2','Rajiv Mehta',        'sr.mehta@dca.com',               'sr_architect', 'Design Consultant Architect (DCA)','+91 90000 00002', true),
  ('00000000-0000-0000-0000-0000000000a3','Priya Sharma',       'jr.sharma@dca.com',              'jr_architect', 'Design Consultant Architect (DCA)','+91 90000 00003', true),
  ('00000000-0000-0000-0000-0000000000a4','Suresh Patil',       'client@sureshbuilders.com',      'client',       'Suresh Builders',                  '+91 90000 00004', true),
  ('00000000-0000-0000-0000-0000000000a5','Patel Construction', 'contractor1@patelconstruct.com', 'contractor',   'Patel Construction Co.',           '+91 90000 00005', true),
  ('00000000-0000-0000-0000-0000000000a6','Kumar Associates',   'contractor2@kumarassoc.com',     'contractor',   'Kumar Associates',                 '+91 90000 00006', true),
  ('00000000-0000-0000-0000-0000000000a7','Sharma Infra',       'contractor3@sharmainfra.com',    'contractor',   'Sharma Infrastructure',            '+91 90000 00007', true)
on conflict (id) do nothing;

-- =============================================================================
-- 2b. ORGANIZATION SETTINGS  (single org record; CLAUDE.md §13)
-- =============================================================================
insert into public.organization_settings (org_name, default_currency, email, phone)
select 'Design Consultant Architect (DCA)', 'INR', 'noreply@dcaarchitects.com', '+91 90000 00001'
where not exists (select 1 from public.organization_settings);

-- =============================================================================
-- 3. MATERIAL LIBRARY  (32 items; item_code auto-generated by trigger)
-- =============================================================================
insert into public.material_library (item_name, category, sub_category, unit, standard_rate, gst_percent, description) values
  -- Civil
  ('PCC 1:4:8 foundation bed',              'Civil','Concrete',    'Cum',  6200.00, 18, 'Plain cement concrete, foundation leveling course'),
  ('RCC M25 footing',                        'Civil','Concrete',    'Cum',  8500.00, 18, 'Reinforced cement concrete M25 for footings'),
  ('RCC M25 column',                         'Civil','Concrete',    'Cum',  9200.00, 18, 'RCC M25 for columns incl. shuttering'),
  ('RCC M25 slab',                           'Civil','Concrete',    'Cum',  8900.00, 18, 'RCC M25 for slabs'),
  ('Brick masonry 230mm',                    'Civil','Masonry',     'Cum',  6800.00, 18, 'First-class brick masonry in CM 1:6'),
  ('AAC block masonry 200mm',                'Civil','Masonry',     'Sqm',   950.00, 18, 'Autoclaved aerated concrete block work'),
  ('Earthwork excavation',                   'Civil','Earthwork',   'Cum',   320.00,  18, 'Excavation in ordinary soil incl. disposal'),
  ('Anti-termite treatment',                 'Civil','Treatment',   'Sqm',    95.00,  18, 'Pre-construction anti-termite soil treatment'),
  ('Steel reinforcement Fe500',              'Civil','Steel',       'Kg',     72.00,  18, 'TMT reinforcement bars Fe500, cut & bent'),
  ('Waterproofing membrane',                 'Civil','Waterproof',  'Sqm',   480.00,  18, 'APP-modified bituminous membrane'),
  -- Electrical
  ('Concealed copper wiring 1.5sqmm point',  'Electrical','Wiring', 'Point', 850.00,  18, 'Light/fan point with 1.5 sqmm FR copper wire'),
  ('Power point 6A/16A',                      'Electrical','Wiring', 'Point',1250.00,  18, '6A/16A power socket point'),
  ('Modular switch 6A',                       'Electrical','Accessories','Nos', 180.00, 18,'6A modular switch, premium grade'),
  ('MCB DB 8-way',                            'Electrical','Distribution','Nos',3800.00,18,'8-way SPN distribution board with MCBs'),
  ('LED panel light 18W',                     'Electrical','Lighting','Nos',  650.00,  18, 'Recessed LED panel, 18W, warm white'),
  ('Ceiling fan 1200mm',                      'Electrical','Fittings','Nos', 2400.00,  18, 'BLDC ceiling fan, energy efficient'),
  ('Cable tray 300mm',                        'Electrical','Cabling','Rmt',   420.00,  18, 'Perforated GI cable tray 300mm'),
  ('Earthing pit',                            'Electrical','Safety', 'Nos',  6500.00,  18, 'Chemical earthing pit with copper electrode'),
  -- Plumbing
  ('CPVC pipe 20mm',                          'Plumbing','Supply',  'Rmt',   180.00,  18, 'CPVC hot/cold water pipe 20mm with fittings'),
  ('PVC drainage pipe 110mm',                 'Plumbing','Drainage','Rmt',   320.00,  18, 'PVC soil/waste pipe 110mm'),
  ('Wash basin ceramic',                      'Plumbing','Sanitary','Nos',  2800.00,  18, 'Wall-mounted ceramic wash basin'),
  ('Water closet floor mounted',              'Plumbing','Sanitary','Nos',  6500.00,  18, 'Floor-mounted EWC with seat cover'),
  ('CP bib cock',                             'Plumbing','Fittings','Nos',   650.00,  18, 'Chrome-plated bib cock, brass'),
  ('Overhead water tank 1000L',               'Plumbing','Storage', 'Nos',  6800.00,  18, 'Triple-layer PE overhead tank 1000L'),
  -- Interior (rate per Sqm — area-based)
  ('Vitrified tile 600x600',                  'Interior','Flooring','Sqm',    95.00,  18, 'Vitrified glazed tile, 600x600mm, matte ivory'),
  ('Granite flooring',                        'Interior','Flooring','Sqm',   180.00,  18, 'Polished granite flooring, 18mm'),
  ('Gypsum false ceiling',                    'Interior','Ceiling', 'Sqm',    85.00,  18, 'Gypsum board false ceiling on GI frame'),
  ('POP punning',                             'Interior','Finishing','Sqm',   38.00,  18, 'Plaster of Paris punning on walls'),
  ('Plastic emulsion paint',                  'Interior','Painting','Sqm',    42.00,  18, 'Premium plastic emulsion, 2 coats + primer'),
  ('Laminated wooden flooring',               'Interior','Flooring','Sqm',   165.00,  18, 'AC4 laminated wooden flooring, 8mm'),
  ('Modular kitchen base unit',               'Interior','Joinery', 'Rft',  4200.00,  18, 'Modular kitchen base cabinet, BWP ply'),
  ('Veneer flush door',                       'Interior','Joinery', 'Nos',  8500.00,  18, 'Solid-core flush door with teak veneer')
on conflict do nothing;

-- =============================================================================
-- 4. DEMO PROJECT
-- =============================================================================
insert into public.projects
  (id, project_code, name, description, location, type, status, sr_architect_id,
   client_email, client_name, budget_estimate, start_date, end_date)
values
  ('00000000-0000-0000-0000-0000000000b1','PROJ-2026-001','Residency Block A — Pune',
   'Phase 1 residential block: foundation, electrical and interior works.',
   'Hinjewadi, Pune','residential','active','00000000-0000-0000-0000-0000000000a2',
   'client@sureshbuilders.com','Suresh Patil',25000000.00,'2026-01-15','2026-12-31')
on conflict (id) do nothing;

-- Team: assign Jr. Priya Sharma to the project (Sr-level assignment).
insert into public.project_team (project_id, user_id, role_in_project, assigned_by) values
  ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a3','BOQ Author','00000000-0000-0000-0000-0000000000a2')
on conflict (project_id, user_id) do nothing;

-- =============================================================================
-- 5. BOQs  (inserted as draft, then walked through the 7-state machine to
-- client_approved so the version-snapshot trigger writes real version history.)
-- =============================================================================
insert into public.boqs
  (id, project_id, boq_number, title, boq_type, boq_mode, description, status, created_by, reviewed_by,
   client_email, client_name, dispatch_date, validity_days, terms_conditions)
values
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b1','BOQ-2026-001','Foundation Works',
   'civil','detailed','Earthwork, PCC, RCC footings and columns for Block A.','draft','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a2',
   'client@sureshbuilders.com','Suresh Patil', now(), 30, 'Rates inclusive of material and labour. Valid 30 days.'),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b1','BOQ-2026-002','Electrical Works',
   'electrical','detailed','Concealed wiring, DBs, lighting and fittings for Block A.','draft','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a2',
   'client@sureshbuilders.com','Suresh Patil', now(), 30, 'Rates inclusive of material and labour. Valid 30 days.'),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000b1','BOQ-2026-003','Interior Finishing',
   'interior','detailed','Flooring, false ceiling and painting for Block A.','draft','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a2',
   'client@sureshbuilders.com','Suresh Patil', now(), 30, 'Rates inclusive of material and labour. Valid 30 days.')
on conflict (id) do nothing;

-- Sections (one per BOQ for the demo)
insert into public.boq_sections (id, boq_id, section_type, section_name, display_order) values
  ('00000000-0000-0000-0000-0000000b0021','00000000-0000-0000-0000-0000000000b2','Civil',     'Civil & Foundation', 1),
  ('00000000-0000-0000-0000-0000000b0031','00000000-0000-0000-0000-0000000000b3','Electrical','Electrical Works',   1),
  ('00000000-0000-0000-0000-0000000b0041','00000000-0000-0000-0000-0000000000b4','Interior',  'Interior Finishing', 1)
on conflict (id) do nothing;

-- Foundation items (quantity × rate)
insert into public.boq_items
  (boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, short_description, display_order)
values
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-001','Earthwork excavation',      'Cum', 420.000, 320.00, 18, 'Excavation in ordinary soil',      1),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-002','PCC 1:4:8 foundation bed',  'Cum',  85.000, 6200.00,18, 'PCC leveling course',              2),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-003','RCC M25 footing',           'Cum', 120.000, 8500.00,18, 'RCC M25 footings',                 3),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-004','Steel reinforcement Fe500', 'Kg',12500.000,  72.00, 18, 'TMT bars Fe500',                   4)
on conflict do nothing;

-- Electrical items (fixed UUIDs so bids can reference them) (quantity × rate)
insert into public.boq_items
  (id, boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, short_description, display_order)
values
  ('00000000-0000-0000-0000-00000000e001','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-001','Concealed copper wiring point','Point',180.000, 850.00,18,'Light/fan point 1.5 sqmm',1),
  ('00000000-0000-0000-0000-00000000e002','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-002','Power point 6A/16A',          'Point', 60.000,1250.00,18,'6A/16A power socket',     2),
  ('00000000-0000-0000-0000-00000000e003','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-003','MCB DB 8-way',                'Nos',    8.000,3800.00,18,'8-way SPN DB',            3),
  ('00000000-0000-0000-0000-00000000e004','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-004','LED panel light 18W',         'Nos',   95.000, 650.00,18,'Recessed LED panel 18W',  4),
  ('00000000-0000-0000-0000-00000000e005','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-005','Ceiling fan 1200mm',          'Nos',   40.000,2400.00,18,'BLDC ceiling fan',        5)
on conflict do nothing;

-- Interior items (length × width × rate — area formula)
insert into public.boq_items
  (boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, length, width, short_description, display_order)
values
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-001','Vitrified tile 600x600',  'Sqm', 1, 95.00,18, 12.000, 10.000,'Living/bed flooring',  1),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-002','Gypsum false ceiling',    'Sqm', 1, 85.00,18, 12.000, 10.000,'Drawing room ceiling', 2),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-003','Plastic emulsion paint',  'Sqm', 1, 42.00,18, 40.000, 11.000,'Internal wall paint',  3)
on conflict do nothing;

-- Walk BOQs through the 7-state machine to capture version snapshots
-- (pending_sr_review -> v1, client_approved -> v2), ending client-approved.
update public.boqs set status = 'pending_sr_review' where id in
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b4');
update public.boqs set status = 'sr_approved' where id in
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b4');
update public.boqs set status = 'client_review' where id in
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b4');
update public.boqs set status = 'client_approved' where id in
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b4');

-- =============================================================================
-- 6. AGGREGATION  ("All Phase 1 BOQs")
-- =============================================================================
insert into public.boq_aggregations (id, project_id, aggregation_name, created_by) values
  ('00000000-0000-0000-0000-0000000a0001','00000000-0000-0000-0000-0000000000b1','All Phase 1 BOQs','00000000-0000-0000-0000-0000000000a2')
on conflict (id) do nothing;

insert into public.boq_aggregation_items (aggregation_id, boq_id, included) values
  ('00000000-0000-0000-0000-0000000a0001','00000000-0000-0000-0000-0000000000b2', true),
  ('00000000-0000-0000-0000-0000000a0001','00000000-0000-0000-0000-0000000000b3', true),
  ('00000000-0000-0000-0000-0000000a0001','00000000-0000-0000-0000-0000000000b4', true)
on conflict do nothing;

-- =============================================================================
-- 7. TENDER  (published on the Electrical BOQ) + invitations + bids
-- =============================================================================
insert into public.tenders
  (id, boq_id, project_id, tender_number, title, description, status, created_by,
   submission_deadline, site_visit_required, bid_bond_required, bid_bond_amount, terms_conditions)
values
  ('00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b1',
   'TND-2026-001','Electrical Works — Block A','Tender for electrical works as per BOQ-2026-002.',
   'published','00000000-0000-0000-0000-0000000000a2', now() + interval '10 days',
   true, true, 50000.00, 'Bids valid 60 days. Bid bond refundable.')
on conflict (id) do nothing;

-- Invite 3 contractors
insert into public.tender_invitations (tender_id, contractor_id, invited_by, email_sent_at, status) values
  ('00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a2', now(),'bid_submitted'),
  ('00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a2', now(),'bid_submitted'),
  ('00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000a2', now(),'invited')
on conflict (tender_id, contractor_id) do nothing;

-- Bid 1 — Patel Construction (overall slightly above architect estimate)
insert into public.vendor_bids (id, tender_id, contractor_id, status, remarks, submitted_at) values
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a5','submitted','Inclusive of all taxes.', now())
on conflict (id) do nothing;
insert into public.vendor_bid_items (bid_id, boq_item_id, quoted_rate) values
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000e001', 880.00),   -- +3.5%  green
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000e002',1400.00),   -- +12%   red
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000e003',3850.00),   -- +1.3%  green
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000e004', 640.00),   -- -1.5%  green
  ('00000000-0000-0000-0000-0000000f0001','00000000-0000-0000-0000-00000000e005',2450.00)    -- +2%    green
on conflict do nothing;

-- Bid 2 — Kumar Associates (overall lowest -> expected L1; one suspiciously low)
insert into public.vendor_bids (id, tender_id, contractor_id, status, remarks, submitted_at) values
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a6','submitted','Best competitive rates.', now())
on conflict (id) do nothing;
insert into public.vendor_bid_items (bid_id, boq_item_id, quoted_rate) values
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000e001', 820.00),   -- -3.5%  green
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000e002',1180.00),   -- -5.6%  orange (low)
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000e003',3700.00),   -- -2.6%  green
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000e004', 610.00),   -- -6.2%  orange (low)
  ('00000000-0000-0000-0000-0000000f0002','00000000-0000-0000-0000-00000000e005',2350.00)    -- -2%    green
on conflict do nothing;

-- Contractor 3 (Sharma Infra) is invited but has NOT bid -> pending column in matrix.

-- =============================================================================
-- Done. Login with any account above using password: Password123!
-- =============================================================================
