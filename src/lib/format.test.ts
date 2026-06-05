import { describe, it, expect } from "vitest";
import { formatINR, formatDate } from "@/lib/format";

// =============================================================================
// Display formatters (CLAUDE.md §2): Indian currency grouping + DD MMM YYYY.
// =============================================================================

describe("formatINR — Indian digit grouping", () => {
  it("groups lakhs/crores (2-2-3 pattern)", () => {
    expect(formatINR(1000)).toBe("₹ 1,000");
    expect(formatINR(100000)).toBe("₹ 1,00,000"); // one lakh
    expect(formatINR(2500000)).toBe("₹ 25,00,000"); // twenty-five lakh
    expect(formatINR(10000000)).toBe("₹ 1,00,00,000"); // one crore
  });

  it("whole rupees by default, paise when asked", () => {
    expect(formatINR(1234.5)).toBe("₹ 1,235"); // rounded, no paise
    expect(formatINR(1234.5, true)).toBe("₹ 1,234.50");
    expect(formatINR(0)).toBe("₹ 0");
  });

  it("returns em-dash for null / undefined / NaN", () => {
    expect(formatINR(null)).toBe("—");
    expect(formatINR(undefined)).toBe("—");
    expect(formatINR(Number.NaN)).toBe("—");
  });
});

describe("formatDate — DD MMM YYYY", () => {
  it("formats a date (local time, no tz drift)", () => {
    expect(formatDate("2026-06-05T12:00:00")).toBe("05 Jun 2026");
  });

  it("zero-pads the day", () => {
    expect(formatDate("2026-01-09T12:00:00")).toBe("09 Jan 2026");
  });

  it("returns em-dash for empty / invalid input", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });
});
