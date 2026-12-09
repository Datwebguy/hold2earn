import { describe, expect, it } from "vitest";
import raw from "../data/kpi.json";
import { compactMoney, daysUntil } from "../lib/kpi";

describe("kpi snapshot sanity", () => {
  const entries = Object.entries(raw.stocks as Record<string, any>);
  it("has the stocks we claim", () => expect(entries.length).toBe(14));
  it.each(entries)("%s: low <= avg <= high, dates valid", (_sym, k) => {
    expect(k.revLow).toBeLessThanOrEqual(k.revAvg);
    expect(k.revAvg).toBeLessThanOrEqual(k.revHigh);
    expect(k.analysts).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(k.reportDate))).toBe(false);
    expect(Date.parse(k.reportDate)).toBeGreaterThan(Date.parse("2026-12-01"));
    expect(k.epsBeats.every((b: number) => b === 0 || b === 1)).toBe(true);
  });
  it("formats money", () => {
    expect(compactMoney(130267793180)).toBe("$130.3B");
    expect(compactMoney(887695790)).toBe("$887.7M");
    expect(compactMoney(130035175130000, "KRW")).toBe("₩130.0T");
  });
  it("daysUntil counts forward and back", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(daysUntil("2026-12-14", now)).toBe(5);
    expect(daysUntil("2026-12-01", now)).toBeLessThan(0);
  });
});
