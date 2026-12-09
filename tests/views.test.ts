import { describe, expect, it } from "vitest";
import { judge, matchQuarter, tickerFor, viewMessage } from "@/lib/views";

describe("revenue views", () => {
  it("judges long and short", () => {
    expect(judge("long", 100, 101)).toBe("correct");
    expect(judge("long", 100, 99)).toBe("wrong");
    expect(judge("short", 100, 99)).toBe("correct");
    expect(judge("short", 100, 101)).toBe("wrong");
    expect(judge("long", 100, 100)).toBe("wrong");
    expect(judge("short", 100, 100)).toBe("wrong");
  });
  it("matches a fiscal quarter that ends a few days off", () => {
    const rows = [{ date: "2027-01-26", revenue: 5 }, { date: "2026-10-27", revenue: 4 }];
    expect(matchQuarter(rows, "2027-01-31")?.revenue).toBe(5);
    expect(matchQuarter(rows, "2026-07-31")).toBeUndefined();
  });
  it("maps tickers", () => {
    expect(tickerFor("NVDAc")).toBe("NVDA");
    expect(tickerFor("SKHYc")).toBe("000660.KS");
  });
  it("signed message is stable and lowercases the wallet", () => {
    const m = viewMessage({ wallet: "0xABC", symbol: "NVDAc", quarterEnd: "2027-01-31", side: "long", time: "t" });
    expect(m).toContain("Wallet: 0xabc");
    expect(m).toContain("LONG");
  });
});

import { quarterFromSec } from "@/lib/views";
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
