import { describe, it, expect } from "vitest";
import { addItemSchema, saveBoqSchema } from "@/lib/validations/boq";
import { awardTenderSchema } from "@/lib/validations/tender";
import { saveBidSchema } from "@/lib/validations/bid";
import { importLibraryItemSchema } from "@/lib/validations/library";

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

  it("accepts every allowed GST slab and rejects off-slab values", () => {
    // All 6 slabs (CLAUDE.md §7) — incl. 9 and 28, added in the 3→6 expansion.
    for (const g of [0, 5, 9, 12, 18, 28]) {
      expect(addItemSchema.safeParse({ ...base, gst_percent: g }).success).toBe(true);
    }
    for (const g of [7, 10, 15, 3]) {
      expect(addItemSchema.safeParse({ ...base, gst_percent: g }).success).toBe(false);
    }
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

describe("saveBoqSchema (bulk autosave / manual save)", () => {
  // Mirrors what the editor's buildPayload sends: blank text fields are "" (via
  // `?? ""`), not null. Only item_code is sent as a raw null.
  const header = {
    title: "Civil Works",
    description: "",
    client_name: "",
    client_email: "",
    terms_conditions: "",
    validity_days: "",
  };
  const item = {
    id: UUID,
    section_id: UUID2,
    item_name: "New item",
    unit: "Nos",
    quantity: 1,
    architect_rate: 0,
    gst_percent: 18,
  };

  // Regression: a manually-added item has item_code = null (only library
  // imports carry a code). The editor sends it as null, so a string-only
  // optional() would reject the whole batch and the save would silently fail
  // with no DB write. Nullable optional text MUST accept null.
  it("accepts a manually-added item whose item_code is null", () => {
    const r = saveBoqSchema.safeParse({
      boq_id: UUID3,
      header,
      sections: [],
      items: [{ ...item, item_code: null }],
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.items[0].item_code).toBeNull();
  });

  it("turns blank header text fields into null", () => {
    const r = saveBoqSchema.safeParse({
      boq_id: UUID3,
      header,
      sections: [],
      items: [item],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.header.description).toBeNull();
      expect(r.data.header.client_email).toBeNull();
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

describe("importLibraryItemSchema (Excel/CSV row)", () => {
  // The importer funnels spreadsheet rows through the SAME rules as the manual
  // form, but tolerates how spreadsheets carry values (any-case category, money
  // as text with ₹/commas/%, GST as a number or string). An imported row must
  // never be able to bypass a rule the form enforces.
  const base = {
    item_name: "Cement OPC 53 Grade",
    category: "Civil",
    unit: "Bag",
    standard_rate: 420,
    gst_percent: 28,
  };

  it("accepts a clean row", () => {
    expect(importLibraryItemSchema.safeParse(base).success).toBe(true);
  });

  it("normalises category casing to the canonical value", () => {
    const r = importLibraryItemSchema.safeParse({ ...base, category: "civil" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.category).toBe("Civil");
    const r2 = importLibraryItemSchema.safeParse({ ...base, category: "FINISHING" });
    if (r2.success) expect(r2.data.category).toBe("Finishing");
  });

  it("rejects an unknown category", () => {
    expect(
      importLibraryItemSchema.safeParse({ ...base, category: "Concrete" }).success,
    ).toBe(false);
  });

  it("reads rate as text with ₹, commas and stray spaces", () => {
    const r = importLibraryItemSchema.safeParse({ ...base, standard_rate: "₹ 1,250.50" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.standard_rate).toBe(1250.5);
  });

  it("reads GST whether it's a number, '18' or '18%'", () => {
    for (const g of [18, "18", "18%"]) {
      const r = importLibraryItemSchema.safeParse({ ...base, gst_percent: g });
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.gst_percent).toBe(18);
    }
  });

  it("still rejects an off-slab GST and a negative rate", () => {
    expect(importLibraryItemSchema.safeParse({ ...base, gst_percent: 7 }).success).toBe(false);
    expect(importLibraryItemSchema.safeParse({ ...base, standard_rate: -1 }).success).toBe(false);
  });

  it("requires item_name and unit", () => {
    expect(importLibraryItemSchema.safeParse({ ...base, item_name: "" }).success).toBe(false);
    expect(importLibraryItemSchema.safeParse({ ...base, unit: "" }).success).toBe(false);
  });

  it("turns blank optional fields into null", () => {
    const r = importLibraryItemSchema.safeParse({ ...base, sub_category: "", description: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.sub_category).toBeNull();
      expect(r.data.description).toBeNull();
    }
  });
});
