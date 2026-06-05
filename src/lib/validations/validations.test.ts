import { describe, it, expect } from "vitest";
import { addItemSchema } from "@/lib/validations/boq";
import { awardTenderSchema } from "@/lib/validations/tender";
import { saveBidSchema } from "@/lib/validations/bid";

// =============================================================================
// Zod schemas shared client + server (CLAUDE.md §10). The server actions re-run
// these before any mutation, so they are the input contract; verify the money
// rules (non-negative, no NaN/Infinity) and that generated columns can't sneak
// in via the client.
// =============================================================================

const UUID = "00000000-0000-0000-0000-000000000001";
const UUID2 = "00000000-0000-0000-0000-000000000002";
const UUID3 = "00000000-0000-0000-0000-000000000003";

describe("addItemSchema (BOQ line item)", () => {
  const base = {
    boq_id: UUID,
    section_id: UUID2,
    item_name: "RCC M25",
    unit: "Cum",
    quantity: 10,
    architect_rate: 4500,
    gst_percent: 18,
  };

  it("accepts a valid item and coerces numeric strings", () => {
    const r = addItemSchema.safeParse({ ...base, quantity: "10", architect_rate: "4500" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.quantity).toBe(10);
      expect(r.data.architect_rate).toBe(4500);
    }
  });

  it("rejects a negative quantity", () => {
    expect(addItemSchema.safeParse({ ...base, quantity: -1 }).success).toBe(false);
  });

  it("rejects a negative rate", () => {
    expect(addItemSchema.safeParse({ ...base, architect_rate: -100 }).success).toBe(false);
  });

  it("rejects an off-slab GST percent", () => {
    expect(addItemSchema.safeParse({ ...base, gst_percent: 7 }).success).toBe(false);
    expect(addItemSchema.safeParse({ ...base, gst_percent: 18 }).success).toBe(true);
  });

  it("rejects NaN / Infinity rates", () => {
    expect(addItemSchema.safeParse({ ...base, architect_rate: "abc" }).success).toBe(false);
    expect(addItemSchema.safeParse({ ...base, quantity: Infinity }).success).toBe(false);
  });

  it("normalises empty dimensions to null (qty × rate path)", () => {
    const r = addItemSchema.safeParse({ ...base, length: "", width: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.length).toBeNull();
      expect(r.data.width).toBeNull();
    }
  });

  it("rejects a zero/negative dimension when one is supplied", () => {
    expect(addItemSchema.safeParse({ ...base, length: 0, width: 3 }).success).toBe(false);
    expect(addItemSchema.safeParse({ ...base, length: 4, width: 3 }).success).toBe(true);
  });

  it("does NOT accept generated money columns from the client", () => {
    const r = addItemSchema.safeParse({
      ...base,
      amount: 999999,
      gst_amount: 999999,
      total_with_gst: 999999,
    });
    // Extra keys are stripped (Zod object default) — they never reach the DB.
    expect(r.success).toBe(true);
    if (r.success) {
      expect("amount" in r.data).toBe(false);
      expect("total_with_gst" in r.data).toBe(false);
    }
  });
});

describe("awardTenderSchema", () => {
  it("requires valid tender id and bid id", () => {
    expect(awardTenderSchema.safeParse({ id: UUID, bid_id: UUID2 }).success).toBe(true);
    expect(awardTenderSchema.safeParse({ id: "nope", bid_id: UUID2 }).success).toBe(false);
    expect(awardTenderSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe("saveBidSchema (blind contractor bid)", () => {
  const valid = {
    tender_id: UUID,
    items: [{ boq_item_id: UUID2, quoted_rate: 4200 }],
  };

  it("accepts at least one quoted line", () => {
    expect(saveBidSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects an empty item list", () => {
    expect(saveBidSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
  });

  it("rejects a negative quoted rate", () => {
    const r = saveBidSchema.safeParse({
      ...valid,
      items: [{ boq_item_id: UUID3, quoted_rate: -1 }],
    });
    expect(r.success).toBe(false);
  });

  it("does NOT accept quoted_amount from the client (DB computes it)", () => {
    const r = saveBidSchema.safeParse({
      ...valid,
      items: [{ boq_item_id: UUID2, quoted_rate: 4200, quoted_amount: 1 }],
    });
    expect(r.success).toBe(true);
    if (r.success) expect("quoted_amount" in r.data.items[0]).toBe(false);
  });
});
