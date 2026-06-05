# E2E-TEST-PLAN.md — Step 17 Execution Runbook

> The final build-order step (CLAUDE.md §11.17): **end-to-end test all 5 role flows,
> positive + negative cases.** This runbook *operationalizes* the canonical pass/fail
> matrix in [`TEST_PLAN.md`](./TEST_PLAN.md) — same row IDs (S1–S9, B1–B6, … M1–M6) —
> turning each into concrete, click-by-click steps against a deployed instance seeded
> with the §13 demo data.

There are **two layers**:

| Layer | What it covers | How it runs |
|---|---|---|
| **Automated unit tests** (Vitest) | Pure, deterministic logic — the §6 calc engine, §12 matrix L1/tie/deviation, formatters, role allow-lists, Zod input contracts | `npm test` — runs anywhere, no DB |
| **Manual E2E checklist** (this doc) | Everything that needs a live database: RLS, field masking, role routing, state machine, emails, exports | Executed by hand against a deployed Supabase + the running app |

The split is deliberate: **RLS is the security boundary**, and RLS can only be proven
against a real Postgres with real auth sessions — never from a mocked unit test. The
unit tests lock down the math and the allow-lists; the manual pass proves the boundary.

---

## 1. Automated coverage (`npm test`)

53 tests, 5 files. Run `npm test` (or `npm run test:watch`). Mapping to the canonical matrix:

| Test file | Verifies | TEST_PLAN rows |
|---|---|---|
| `src/lib/calc.test.ts` | qty×rate, area=L×W, GST, section/grand totals, bid amount, paise rounding | **E3, E4, E5**, I7 (amount) |
| `src/lib/comparison.test.ts` | deviation bands ±5%, L1 lowest total, tie within a paise, neutral/div-by-zero | **K1, K2, K6** |
| `src/lib/format.test.ts` | ₹ Indian grouping, DD MMM YYYY, em-dash fallbacks | §2 display conventions |
| `src/lib/roles.test.ts` | per-role route allow-lists, prefix matching | **S4, S5, S6** (frontend layer) |
| `src/lib/validations/validations.test.ts` | non-negative money, off-slab GST, empty dims→null, generated columns stripped from client payloads | **D2, E6, E7, E8a** + §10 "generated columns are truth" |

> ⚠️ The role tests assert the *frontend* allow-list only. They are convenience guards.
> The **authoritative** checks for S4/S5/S6 are the server-side `requireRole` + RLS steps
> in §4 below — those must also pass.

---

## 2. Environment setup (once)

1. **Database** — apply every migration in `supabase/migrations/` (1 → 11) to a fresh
   Supabase project: `npm run db:reset` (local) or `supabase db push` (hosted). Confirm
   the two masking views exist: `boq_items_visible`, `vendor_bid_items_visible`.
2. **Seed data** — load the §13 seed (7 users, ≥30 library items, "Residency Block A —
   Pune" with 3 finalized BOQs, 1 aggregation, 1 published tender with 2 submitted bids +
   1 pending). Demo is matrix-ready out of the box.
3. **Edge Functions** — `supabase functions deploy send-email process-email-outbox tender-reminders`.
   Set function secrets: `RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`.
4. **Crons** — uncomment and run the `pg_cron`/`pg_net` schedule block at the bottom of
   `20260605000011_email_outbox_reminders.sql` (needs the `pg_cron`, `pg_net` extensions
   and the service-role key in Vault). Schedules: `process-email-outbox` every 5 min,
   `tender-reminders` hourly.
5. **App** — set `.env.local` (Supabase URL + anon key, `SITE_URL`) and `npm run build && npm start`.

### Seed users (CLAUDE.md §13)

| Role | Login | Auth method |
|---|---|---|
| Admin | `admin@dca.com` | email/password |
| Sr. Architect (Rajiv Mehta) | `sr.mehta@dca.com` | email/password |
| Jr. Architect (Priya Sharma) | `jr.sharma@dca.com` | email/password |
| Client | `client@sureshbuilders.com` | **Google OAuth only** |
| Contractor 1 | `contractor1@patelconstruct.com` | email/password |
| Contractor 2 | `contractor2@kumarassoc.com` | email/password |
| Contractor 3 | `contractor3@sharmainfra.com` | email/password |

> Tip: keep three browser profiles / incognito windows open (internal, client, contractor)
> so you can act as multiple roles without re-login thrash.

---

## 3. Security spot-checks (build-blocking — run FIRST)

These map to **S1–S9**. If any fails, stop — it's a release blocker (CLAUDE.md §4).

- [ ] **S1 — Contractor BOQ payload.** As contractor1, open the invited tender's item
  list. Inspect the network response (or the rendered table): it must contain **only**
  `item_name, unit, quantity`. No `architect_rate`, `amount`, `gst_amount`, `section_total`,
  `grand_total` anywhere in the payload. *(Served via `boq_items_visible`, not the base table.)*
- [ ] **S2 — Cross-contractor bid.** As contractor1, attempt to read contractor2's bid
  (guess the bid id / hit the bid API). Result: empty / 403 at the DB layer.
- [ ] **S3 — Jr. sees no quoted rates.** As jr.sharma, query `vendor_bid_items_visible`
  for a tender's bids: every `quoted_rate` is `NULL`.
- [ ] **S4 — Jr. opens matrix URL.** As jr.sharma, navigate directly to
  `/tenders/<id>/matrix`. Result: blocked (server `requireRole(["admin","sr_architect"])` → 403/redirect).
- [ ] **S5 — Client opens matrix/library URL.** As client, hit `/tenders/<id>/matrix` and
  `/library` directly. Both denied.
- [ ] **S6 — Jr. opens unassigned project.** As jr.sharma, open a project where they are
  NOT in `project_team`. Denied (RLS `has_project_access`).
- [ ] **S7 — Client email mismatch.** As a Google account whose email ≠ `project.client_email`,
  open a dispatched BOQ. Denied.
- [ ] **S8 — Direct DB as contractor role.** With a contractor JWT, `select *` on `boq_items`
  base table. No masked fields returned (contractor has no base-table SELECT grant).
- [ ] **S9 — Spoofed role header.** Replay any internal mutation (e.g. dispatch BOQ) while
  forging a `role: sr_architect` header as contractor. Server re-check + RLS reject.

---

## 4. Role-journey scripts (M1–M6)

Each journey is the positive path; ▸ bullets are the negative cases to attempt inline.
Tick a box only when the **Expected** result is observed.

### M1 — Admin onboards, Sr. sets up project *(B, C)*
1. [ ] Login `admin@dca.com` → **Admin dashboard** (project stats, BOQ status bar, user count). *(B1)*
2. [ ] Users → create a new Jr. Architect → account is usable. *(B4)*
   - ▸ [ ] Re-add the same email → **rejected, duplicate**. *(B5)*
3. [ ] Deactivate a user → that user can no longer log in ("account deactivated"). *(B3)*
4. [ ] Login `sr.mehta@dca.com` → Projects → create project → **auto `PROJ-YYYY-NNN`**, Sr set to self. *(C1)*
   - ▸ [ ] Sr. tries to *create a user account* → no such affordance (system-level is Admin-only). *(B6)*
5. [ ] Project → Team → assign `jr.sharma` → Jr. now sees the project. *(C2)*
   - ▸ [ ] Assign same Jr. again → "Already on team". *(C3)*
   - ▸ [ ] Try to assign the client/contractor → filtered out of the picker. *(C4)*

### M2 — Jr. builds BOQ → Sr. approves → dispatch *(D, E, F)*
1. [ ] Login `jr.sharma` → create BOQ on the **assigned** project → status `draft`, **auto BOQ number**. *(E1)*
   - ▸ [ ] Try creating on an unassigned/archived project → blocked. *(E2)*
2. [ ] Add a **Civil** section + item (qty 10 × ₹4,500, 18%): inline amount **₹45,000**, GST **₹8,100**, total **₹53,100**. *(E3, E5)* — matches `calc.test.ts`.
3. [ ] Add an **Interior** section + item with L=4, W=3, rate ₹1,200, 12%: area 12 → amount **₹14,400**, total **₹16,128**. *(E4)*
   - ▸ [ ] Set qty ≤ 0, or L/W = 0 → blocked. *(E6)*  ▸ [ ] Negative rate → blocked. *(E7)*
   - ▸ [ ] Add a section with no type chosen → "Select a section type". *(E8a)*
4. [ ] Import a few rows from the Library → injected, editable, independent of the library record. *(E8)*
5. [ ] Wait 30s without saving → "Saved" indicator (autosave). *(E9)*
   - ▸ [ ] Submit with an empty section → specific error. *(E10)*
6. [ ] Submit valid BOQ → **v1 frozen** in version history, status `internal_review`, Sr notified. *(E11, L4)*
7. [ ] Login `sr.mehta` → open BOQ for review → edit one rate → **audit logged**, Jr notified, stays in review. *(F1)*
   - ▸ [ ] Reject with no comment → blocked. *(F2)*
8. [ ] Reject **with** comment → back to `draft`, `revision_count++`, **new version**, Jr notified. *(F3)*
9. [ ] (Jr. fixes & resubmits.) Sr. → Dispatch.
   - ▸ [ ] Dispatch with no client email → prompt to add one. *(F4)*
10. [ ] Add client email = `client@sureshbuilders.com` → Dispatch → status `client_dispatched`, **email sent**. *(F5)*
    - ▸ [ ] Reopen the dispatched BOQ in the editor → read-only. *(F6)*

### M3 — Client revision loop → approve *(G)*
1. [ ] Login as the **client** Google account = `client@sureshbuilders.com` → clean portal, BOQ visible with **all financials**. *(G2)*
   - ▸ [ ] Login with a different Google account → denied, email hint shown. *(G1, S7)*
2. [ ] Request revision with **no note** → blocked. *(G4)*
3. [ ] Request revision **with per-item remarks** → routed to Sr, remarks highlighted on the items. *(G5)*
4. [ ] Sr. resolves → re-dispatches.
   - ▸ [ ] Open the *old* client link after re-dispatch → "a newer version was sent". *(G6)*
5. [ ] Client approves → status `finalized`, BOQ **immutable**, team notified, **"Raise Tender" unlocks**. *(G3)*

### M4 — Tender creation → invite → publish *(I1–I4)*
1. [ ] Login `sr.mehta` (or Jr. after finalize) → raise tender from the finalized BOQ.
   - ▸ [ ] Try to raise a tender on a **non-finalized** BOQ → blocked. *(I1)*
   - ▸ [ ] Set a submission deadline in the past → blocked. *(I2)*
2. [ ] Invite contractors 1, 2, 3.
   - ▸ [ ] Publish with **0** contractors → blocked. *(I3)*
3. [ ] Publish → invitation **emails sent**, status `published`. *(I4)*
   - ▸ [ ] Try to unpublish after a bid exists → blocked. *(I5)*

### M5 — Bids → negotiate → matrix → award L1 *(I6–I10, J, K)*
1. [ ] Login `contractor1` → open invited tender → sees **item/unit/qty only**, no rates/totals. *(I6, S1)*
2. [ ] Enter blind rates → submit → bid **locked**, confirmation email, invitation status → bid_submitted. *(I7)*
   - ▸ [ ] Re-open the submitted bid → read-only. *(I9)*
   - ▸ [ ] (On a tender past deadline) attempt to submit → blocked. *(I8)*
3. [ ] **24h reminder** *(I10, L3)*: with `tender-reminders` deployed and a tender closing
   within 24h, run the function (or wait for cron). A **non-bidding** invited contractor
   receives the reminder email + in-app notice; `reminder_sent_at` is stamped so a second
   run does **not** re-send.
4. [ ] **Negotiation** *(J)*: as a contractor on a `published`, pre-deadline tender, request
   a rate amendment on one item.
   - ▸ [ ] Try to negotiate **before** submitting / **after** deadline → blocked. *(J1, J2)*
5. [ ] Login `sr.mehta` → Negotiation → **accept** → item rate updated, bid recalced, contractor
   notified, **no new BOQ version** written. *(J3)*  ▸ [ ] **Decline + note** on another → contractor notified. *(J4)*
6. [ ] Open **Comparison Matrix** (`/tenders/<id>/matrix`). Verify color logic: green ±5%,
   red >+5%, orange <−5%; **L1** column gold + badge. *(K1, K2)* — mirrors `comparison.test.ts`.
   - ▸ [ ] Export with **0** bids (use the still-pending tender) → blocked. *(K4)*
7. [ ] Export matrix **PDF** (A3 landscape, branded) and **Excel** (deviation columns). *(K3)*
8. [ ] **Award L1** → atomic: tender `awarded`, **LOI** delivered to L1, **"tender closed"** to others. *(K5)*
   - ▸ [ ] **Tie case** *(K6)*: seed/produce two equal-lowest totals → panel requires **manual** selection (cannot one-click award).
   - ▸ [ ] **Award before deadline** *(K7)*: action warns the deadline hasn't passed.
   - ▸ [ ] **Award an already-awarded tender** *(K9)*: blocked (the `.in("status",[published,under_evaluation])` claim returns 0 rows).
9. [ ] LOI download: as the **winning** contractor, the LOI (PDF) + rate schedule (Excel) links work;
   a **non-winning** contractor sees "awarded to another bidder, now closed" and **no** rate export.

### M6 — Aggregator export *(H)*
1. [ ] Login `sr.mehta` → BOQ Aggregator → multi-select the 3 finalized BOQs → **live** combined subtotal/GST/grand. *(H1)*
   - ▸ [ ] Save with no name, or 0 BOQs selected → blocked. *(H2)*
2. [ ] Export **PDF** and **Excel** → branded header "Design Consultant Architect (DCA)", correct structure. *(H3)*
   - ▸ [ ] Open the saved "All Phase 1 BOQs" aggregation after archiving one BOQ → greyed + warning. *(H4)*

---

## 5. Notifications & version history *(L)*
- [ ] **L1** — Unread badge shows the correct count; clicking a notification deep-links to
  the right BOQ/tender and marks it read.
- [ ] **L2** — Deep-link to a resource you've lost access to → friendly message, not a stack trace.
- [ ] **L3** — Email failure retry: with `RESEND_API_KEY` unset, trigger an email → row lands in
  `email_outbox` (status `pending`); run `process-email-outbox` 3× → after `max_attempts` the row is
  `failed` and **every active Admin** gets an `email_failed` in-app notice.
- [ ] **L4** — Version list shows v1..vN with actor + timestamp (internal only; client/contractor never see it).
- [ ] **L5 / L6** — *Known gap:* the viewer renders each frozen snapshot read-only but does **not**
  yet diff two versions side-by-side (L5) or disable-compare on a single version (L6). Snapshots
  are immutable and viewable; the diff view is a future enhancement. Record as **N/A — not built**.

---

## 6. Results log

Copy this block per run.

```
Run date: __________   Build: __________   Tester: __________
Automated:  npm test → __ / 53 passed
Security:   S1 S2 S3 S4 S5 S6 S7 S8 S9          (circle any FAIL)
Journeys:   M1 M2 M3 M4 M5 M6                    (P / F each)
Negatives:  C3 C4 D2 E2 E6 E7 E8a E10 F2 F4 G1 G4 G6 I1 I2 I3 I5 I8 J1 J2 K4 K6 K7 K9 H2 H4
Known gaps: L5, L6 (version diff) — N/A not built
Blockers:   ____________________________________________________
Sign-off:   ____________________________________________________
```

> **Release gate:** Section 3 (S1–S9) and all M-journeys must be **P**. A single security
> FAIL is build-blocking per CLAUDE.md §4 and §14.
