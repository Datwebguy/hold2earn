import { describe, expect, it } from "vitest";
import { canCall, quarterFromSec } from "@/lib/views";

describe("long/short coverage", () => {
  it("only offers stocks we can settle from SEC filings", () => {
    expect(canCall("NVDAc")).toBe(true);
    expect(canCall("SKHYc")).toBe(false);
    expect(canCall("SPCXc")).toBe(false);
  });
});

describe("SEC quarterly revenue", () => {
  const nvda = [
    { start: "2025-01-27", end: "2025-10-26", val: 147811 },
    { start: "2025-07-28", end: "2025-10-26", val: 57006 },
    { start: "2025-01-27", end: "2026-01-25", val: 215938 },
    { start: "2026-04-27", end: "2026-07-26", val: 96221 },
  ];
  it("reads a normal quarter", () => expect(quarterFromSec(nvda, "2026-07-31")).toBe(96221));
  it("derives fiscal Q4 = year minus nine months", () => expect(quarterFromSec(nvda, "2026-01-31")).toBe(215938 - 147811));
  it("returns null before it is filed", () => expect(quarterFromSec(nvda, "2027-01-31")).toBeNull());
});
