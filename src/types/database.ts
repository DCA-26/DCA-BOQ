// Hand-maintained types for now. Replace/augment with generated types via
//   supabase gen types typescript --local > src/types/database.gen.ts
// as the surface grows. Kept minimal for Step 2 (auth).

import type { Role } from "@/lib/roles";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  company_name: string | null;
  phone: string | null;
  // Contractor trade domains (boq_type values). Empty for non-contractors.
  specializations: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// Single org record (one row). Bootstrapped by the first-run setup wizard via
// the service-role client; edited afterwards on the Admin-only Settings page.
export interface OrganizationSettings {
  id: string;
  org_name: string;
  org_logo_url: string | null;
  default_currency: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  project_code: string | null;
  name: string;
  description: string | null;
  location: string | null;
  type: string | null;
  status: string;
  sr_architect_id: string;
  client_email: string | null;
  client_name: string | null;
  budget_estimate: number | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectTeamMember {
  id: string;
  project_id: string;
  user_id: string;
  role_in_project: string | null;
  assigned_by: string | null;
  created_at: string;
}

export interface MaterialLibraryItem {
  id: string;
  item_code: string | null;
  item_name: string;
  category: string;
  sub_category: string | null;
  unit: string;
  standard_rate: number;
  gst_percent: number;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Boq {
  id: string;
  project_id: string;
  boq_number: string | null;
  title: string;
  boq_type: string;
  boq_mode: string;
  description: string | null;
  status: string;
  created_by: string;
  reviewed_by: string | null;
  client_email: string | null;
  client_name: string | null;
  dispatch_date: string | null;
  client_revision_note: string | null;
  revision_count: number;
  subtotal: number;
  total_gst: number;
  grand_total: number;
  terms_conditions: string | null;
  validity_days: number | null;
  created_at: string;
  updated_at: string;
}

export interface BoqSection {
  id: string;
  boq_id: string;
  section_type: string;
  section_name: string;
  display_order: number;
  section_total: number;
  created_at: string;
  updated_at: string;
}

export interface Tender {
  id: string;
  boq_id: string;
  project_id: string;
  tender_number: string | null;
  title: string;
  description: string | null;
  status: string;
  created_by: string | null;
  submission_deadline: string | null;
  site_visit_required: boolean;
  bid_bond_required: boolean;
  bid_bond_amount: number | null;
  terms_conditions: string | null;
  awarded_bid_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenderInvitation {
  id: string;
  tender_id: string;
  contractor_id: string;
  invited_by: string | null;
  invited_at: string;
  email_sent_at: string | null;
  status: string;
  viewed_at: string | null;
}

export interface VendorBid {
  id: string;
  tender_id: string;
  contractor_id: string;
  status: string;
  total_quoted_amount: number;
  remarks: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

// quoted_amount is computed in the DB (BEFORE trigger calc_quoted_amount =
// quoted_rate × boq_item.quantity) — never written by the client.
export interface VendorBidItem {
  id: string;
  bid_id: string;
  boq_item_id: string;
  quoted_rate: number;
  quoted_amount: number;
  remarks: string | null;
}

// Line-item negotiation (Step 12). A contractor proposes proposed_rate on a
// single boq_item during the bid window; original_rate snapshots the (blind)
// architect_rate at request time and must NEVER be returned to the contractor.
export interface BoqAmendment {
  id: string;
  boq_id: string;
  tender_id: string;
  requested_by: string;
  boq_item_id: string;
  original_rate: number;
  proposed_rate: number;
  justification: string | null;
  status: string;
  sr_response_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

// Internal post-bid negotiation (migration 20260617000001). Admin + Sr. Architect
// negotiate a chosen SUBMITTED bid down; the original bid is left untouched. The
// per-item negotiated_amount is computed in the DB (negotiated_rate × quantity).
export interface TenderNegotiation {
  id: string;
  tender_id: string;
  bid_id: string;
  status: string;
  overall_discount_pct: number;
  overall_discount_amount: number;
  notes: string | null;
  created_by: string | null;
  finalized_by: string | null;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenderNegotiationItem {
  id: string;
  negotiation_id: string;
  bid_item_id: string;
  boq_item_id: string;
  negotiated_rate: number;
  negotiated_amount: number;
  remarks: string | null;
}

// Money columns (amount/gst_amount/total_with_gst) are GENERATED in the DB and
// read-only from the app's perspective — never written by the client.
export interface BoqItem {
  id: string;
  boq_id: string;
  section_id: string;
  library_item_id: string | null;
  item_code: string | null;
  item_name: string;
  unit: string;
  quantity: number;
  architect_rate: number;
  gst_percent: number;
  length: number | null;
  width: number | null;
  short_description: string | null;
  detailed_description: string | null;
  display_order: number;
  remarks: string | null;
  amount: number;
  gst_amount: number;
  total_with_gst: number;
  created_at: string;
  updated_at: string;
}

// In-app notification (Step 16). Rows are written ONLY server-side (admin/service
// role) when events fire; a user can read + mark-read their own (migration 9).
export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string | null;
  reference_id: string | null;
  reference_type: string | null;
  is_read: boolean;
  email_sent: boolean;
  created_at: string;
}

// One row per BOQ status transition (workflow timeline, shown in the approval
// panel — Change 8). Written by recordApproval(); see lib/audit.ts.
export interface ApprovalHistory {
  id: string;
  boq_id: string;
  action: string;
  performed_by: string | null;
  performed_by_name: string | null;
  notes: string | null;
  version_number: number | null;
  from_status: string | null;
  to_status: string | null;
  created_at: string;
}

// Org-wide audit feed (Activity page, Admin only — §11). Written by logActivity().
export interface ActivityLog {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  performed_by: string | null;
  performed_by_name: string | null;
  details: string | null;
  project_id: string | null;
  created_at: string;
}

// Frozen BOQ snapshot (Step 7 trigger; viewer in Step 16). The snapshot JSONB is
// denormalised by snapshot_boq_version(): header + sections (each with items).
export interface BoqVersionSnapshotSection {
  section: {
    section_name?: string;
    section_type?: string;
    section_total?: number;
    [k: string]: unknown;
  };
  items: Array<{
    item_name?: string;
    unit?: string;
    quantity?: number;
    architect_rate?: number;
    total_with_gst?: number;
    [k: string]: unknown;
  }>;
}

export interface BoqVersionSnapshot {
  boq: {
    title?: string;
    status?: string;
    subtotal?: number;
    total_gst?: number;
    grand_total?: number;
    [k: string]: unknown;
  };
  sections: BoqVersionSnapshotSection[];
}

export interface BoqVersion {
  id: string;
  boq_id: string;
  version_number: number;
  snapshot: BoqVersionSnapshot;
  status_at_snapshot: string;
  triggered_by: string | null;
  created_at: string;
}
