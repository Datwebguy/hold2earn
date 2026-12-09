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
