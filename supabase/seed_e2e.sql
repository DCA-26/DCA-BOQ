-- =============================================================================
-- seed_e2e.sql — minimal data set for a MANUAL end-to-end test pass
-- -----------------------------------------------------------------------------
-- Creates:
--   • 8 users  — admin, sr_architect, jr_architect, client + 4 CONTRACTORS
--   • org settings + the 32-item material library (for "From Library" testing)
--   • 1 project ("Residency Block A — Pune")
--   • 3 BOQs, 5 items each, left in DRAFT so you can drive the whole
--     7-state workflow by hand: submit → Sr approve → dispatch → client
--     approve → raise tender → invite the 4 contractors → bids → matrix → award.
--
-- Fully idempotent: every insert is ON CONFLICT DO NOTHING, so it is safe to run
-- on top of a fresh wipe (where the user accounts survived) OR a totally empty DB.
-- All accounts share the password:  Password123!
-- Paste into the Supabase SQL editor and run.
-- =============================================================================

-- =============================================================================
-- 1. AUTH USERS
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
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a7','authenticated','authenticated','contractor3@sharmainfra.com',    crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Sharma Infra"}',      now(), now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a8','authenticated','authenticated','contractor4@deshmukhbuild.com',  crypt('Password123!', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}','{"full_name":"Deshmukh Builders"}', now(), now(),'','','','')
on conflict (id) do nothing;

-- Email-provider identities (required for email/password login).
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
  '00000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000a8'
)
and not exists (
  select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email'
);

-- =============================================================================
-- 2. PROFILES  (contractors carry trade specializations for invite filtering)
-- =============================================================================
insert into public.profiles (id, full_name, email, role, company_name, phone, is_active, specializations) values
  ('00000000-0000-0000-0000-0000000000a1','System Admin',       'admin@dca.com',                  'admin',        'Design Consultant Architect (DCA)','+91 90000 00001', true, '{}'),
  ('00000000-0000-0000-0000-0000000000a2','Rajiv Mehta',        'sr.mehta@dca.com',               'sr_architect', 'Design Consultant Architect (DCA)','+91 90000 00002', true, '{}'),
  ('00000000-0000-0000-0000-0000000000a3','Priya Sharma',       'jr.sharma@dca.com',              'jr_architect', 'Design Consultant Architect (DCA)','+91 90000 00003', true, '{}'),
  ('00000000-0000-0000-0000-0000000000a4','Suresh Patil',       'client@sureshbuilders.com',      'client',       'Suresh Builders',                  '+91 90000 00004', true, '{}'),
  ('00000000-0000-0000-0000-0000000000a5','Patel Construction', 'contractor1@patelconstruct.com', 'contractor',   'Patel Construction Co.',           '+91 90000 00005', true, '{civil,plumbing}'),
  ('00000000-0000-0000-0000-0000000000a6','Kumar Associates',   'contractor2@kumarassoc.com',     'contractor',   'Kumar Associates',                 '+91 90000 00006', true, '{electrical,civil}'),
  ('00000000-0000-0000-0000-0000000000a7','Sharma Infra',       'contractor3@sharmainfra.com',    'contractor',   'Sharma Infrastructure',            '+91 90000 00007', true, '{electrical,interior}'),
  ('00000000-0000-0000-0000-0000000000a8','Deshmukh Builders',  'contractor4@deshmukhbuild.com',  'contractor',   'Deshmukh Builders Pvt Ltd',        '+91 90000 00008', true, '{civil,interior,finishing}')
on conflict (id) do nothing;

-- =============================================================================
-- 3. ORGANIZATION SETTINGS
-- =============================================================================
insert into public.organization_settings (org_name, default_currency, email, phone)
select 'Design Consultant Architect (DCA)', 'INR', 'noreply@dcaarchitects.com', '+91 90000 00001'
where not exists (select 1 from public.organization_settings);

-- =============================================================================
-- 4. MATERIAL LIBRARY  (32 items; item_code auto-generated by trigger)
-- =============================================================================
insert into public.material_library (item_name, category, sub_category, unit, standard_rate, gst_percent, description) values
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
  ('Concealed copper wiring 1.5sqmm point',  'Electrical','Wiring', 'Point', 850.00,  18, 'Light/fan point with 1.5 sqmm FR copper wire'),
  ('Power point 6A/16A',                      'Electrical','Wiring', 'Point',1250.00,  18, '6A/16A power socket point'),
  ('Modular switch 6A',                       'Electrical','Accessories','Nos', 180.00, 18,'6A modular switch, premium grade'),
  ('MCB DB 8-way',                            'Electrical','Distribution','Nos',3800.00,18,'8-way SPN distribution board with MCBs'),
  ('LED panel light 18W',                     'Electrical','Lighting','Nos',  650.00,  18, 'Recessed LED panel, 18W, warm white'),
  ('Ceiling fan 1200mm',                      'Electrical','Fittings','Nos', 2400.00,  18, 'BLDC ceiling fan, energy efficient'),
  ('Cable tray 300mm',                        'Electrical','Cabling','Rmt',   420.00,  18, 'Perforated GI cable tray 300mm'),
  ('Earthing pit',                            'Electrical','Safety', 'Nos',  6500.00,  18, 'Chemical earthing pit with copper electrode'),
  ('CPVC pipe 20mm',                          'Plumbing','Supply',  'Rmt',   180.00,  18, 'CPVC hot/cold water pipe 20mm with fittings'),
  ('PVC drainage pipe 110mm',                 'Plumbing','Drainage','Rmt',   320.00,  18, 'PVC soil/waste pipe 110mm'),
  ('Wash basin ceramic',                      'Plumbing','Sanitary','Nos',  2800.00,  18, 'Wall-mounted ceramic wash basin'),
  ('Water closet floor mounted',              'Plumbing','Sanitary','Nos',  6500.00,  18, 'Floor-mounted EWC with seat cover'),
  ('CP bib cock',                             'Plumbing','Fittings','Nos',   650.00,  18, 'Chrome-plated bib cock, brass'),
  ('Overhead water tank 1000L',               'Plumbing','Storage', 'Nos',  6800.00,  18, 'Triple-layer PE overhead tank 1000L'),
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
-- 5. PROJECT + TEAM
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

-- Assign Jr. Priya Sharma to the project (so she can author BOQs).
insert into public.project_team (project_id, user_id, role_in_project, assigned_by) values
  ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a3','jr_architect','00000000-0000-0000-0000-0000000000a2')
on conflict (project_id, user_id) do nothing;

-- =============================================================================
-- 6. BOQs  — left in DRAFT (created_by = Jr). Drive the workflow manually.
-- =============================================================================
insert into public.boqs
  (id, project_id, boq_number, title, boq_type, boq_mode, description, status, created_by, reviewed_by,
   client_email, client_name, validity_days, terms_conditions)
values
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b1','BOQ-2026-001','Foundation Works',
   'civil','detailed','Earthwork, PCC, RCC footings and columns for Block A.','draft','00000000-0000-0000-0000-0000000000a3',null,
   'client@sureshbuilders.com','Suresh Patil', 30, 'Rates inclusive of material and labour. Valid 30 days.'),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b1','BOQ-2026-002','Electrical Works',
   'electrical','detailed','Concealed wiring, DBs, lighting and fittings for Block A.','draft','00000000-0000-0000-0000-0000000000a3',null,
   'client@sureshbuilders.com','Suresh Patil', 30, 'Rates inclusive of material and labour. Valid 30 days.'),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000b1','BOQ-2026-003','Interior Finishing',
   'interior','detailed','Flooring, false ceiling and painting for Block A.','draft','00000000-0000-0000-0000-0000000000a3',null,
   'client@sureshbuilders.com','Suresh Patil', 30, 'Rates inclusive of material and labour. Valid 30 days.')
on conflict (id) do nothing;

-- One section per BOQ.
insert into public.boq_sections (id, boq_id, section_type, section_name, display_order) values
  ('00000000-0000-0000-0000-0000000b0021','00000000-0000-0000-0000-0000000000b2','Civil',     'Civil & Foundation', 1),
  ('00000000-0000-0000-0000-0000000b0031','00000000-0000-0000-0000-0000000000b3','Electrical','Electrical Works',   1),
  ('00000000-0000-0000-0000-0000000b0041','00000000-0000-0000-0000-0000000000b4','Interior',  'Interior Finishing', 1)
on conflict (id) do nothing;

-- BOQ 1 — Foundation (5 items, quantity × rate).
insert into public.boq_items
  (boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, short_description, display_order)
values
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-001','Earthwork excavation',      'Cum',   420.000,  320.00, 18, 'Excavation in ordinary soil', 1),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-002','PCC 1:4:8 foundation bed',  'Cum',    85.000, 6200.00, 18, 'PCC leveling course',         2),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-003','RCC M25 footing',           'Cum',   120.000, 8500.00, 18, 'RCC M25 footings',            3),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-004','RCC M25 column',            'Cum',    95.000, 9200.00, 18, 'RCC M25 columns',             4),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000b0021','C-005','Steel reinforcement Fe500', 'Kg',  12500.000,   72.00, 18, 'TMT bars Fe500',              5)
on conflict do nothing;

-- BOQ 2 — Electrical (5 items, quantity × rate).
insert into public.boq_items
  (boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, short_description, display_order)
values
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-001','Concealed copper wiring point','Point',180.000, 850.00,18,'Light/fan point 1.5 sqmm',1),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-002','Power point 6A/16A',          'Point', 60.000,1250.00,18,'6A/16A power socket',     2),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-003','MCB DB 8-way',                'Nos',    8.000,3800.00,18,'8-way SPN DB',            3),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-004','LED panel light 18W',         'Nos',   95.000, 650.00,18,'Recessed LED panel 18W',  4),
  ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000b0031','E-005','Ceiling fan 1200mm',          'Nos',   40.000,2400.00,18,'BLDC ceiling fan',        5)
on conflict do nothing;

-- BOQ 3 — Interior (5 items, length × width × rate — area formula).
insert into public.boq_items
  (boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, length, width, short_description, display_order)
values
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-001','Vitrified tile 600x600', 'Sqm', 1,  95.00,18, 12.000, 10.000,'Living/bed flooring',  1),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-002','Granite flooring',       'Sqm', 1, 180.00,18,  6.000,  4.000,'Kitchen/lobby floor',  2),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-003','Gypsum false ceiling',   'Sqm', 1,  85.00,18, 12.000, 10.000,'Drawing room ceiling', 3),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-004','POP punning',            'Sqm', 1,  38.00,18, 40.000, 11.000,'Wall punning',         4),
  ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000b0041','I-005','Plastic emulsion paint', 'Sqm', 1,  42.00,18, 40.000, 11.000,'Internal wall paint',  5)
on conflict do nothing;

-- =============================================================================
-- Done. Log in (password: Password123!) and run the flow:
--   jr.sharma@dca.com  → open each draft BOQ, Submit for review
--   sr.mehta@dca.com   → Approve, then Dispatch to client
--   client@sureshbuilders.com → Approve (or Request revision)
--   sr.mehta@dca.com   → Raise Tender, invite the 4 contractors
--   contractorN@...    → Submit blind bids
--   sr.mehta@dca.com   → Comparison Matrix → Award L1
-- =============================================================================
