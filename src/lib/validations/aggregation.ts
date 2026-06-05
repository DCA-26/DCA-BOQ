import { z } from "zod";

// Shared client + server schemas for the BOQ Aggregator (Step 9). The aggregator
// is an internal tool (admin/sr/jr with project access — RLS is_internal AND
// has_project_access, migration 6); server actions re-check the role too.

export const createAggregationSchema = z.object({
  project_id: z.string().uuid("Select a project"),
  aggregation_name: z
    .string()
    .trim()
    .min(2, "Name is required")
    .max(160, "Too long"),
});
export type CreateAggregationInput = z.infer<typeof createAggregationSchema>;

export const renameAggregationSchema = z.object({
  id: z.string().uuid("Invalid aggregation id"),
  aggregation_name: z
    .string()
    .trim()
    .min(2, "Name is required")
    .max(160, "Too long"),
});
export type RenameAggregationInput = z.infer<typeof renameAggregationSchema>;

export const deleteAggregationSchema = z.object({
  id: z.string().uuid("Invalid aggregation id"),
});
export type DeleteAggregationInput = z.infer<typeof deleteAggregationSchema>;

// Replace the set of BOQs in an aggregation. The editor sends the full selection;
// the action reconciles (adds new, removes dropped). Rows are stored included=true.
export const setAggregationBoqsSchema = z.object({
  aggregation_id: z.string().uuid("Invalid aggregation id"),
  boq_ids: z.array(z.string().uuid()).max(200),
});
export type SetAggregationBoqsInput = z.infer<typeof setAggregationBoqsSchema>;
