/** Pure helpers for settling revenue calls from official SEC filings (used by the API and tests). */

/** Stocks we can settle from SEC filings. CIKs are SEC company ids, each verified by entity name. SpaceX and SK hynix are not offered. */
export const SEC_CIK: Record<string, number> = {
  NVDAc: 1045810, AAPLc: 320193, MSFTc: 789019, ORCLc: 1341439, METAc: 1326801, GOOGLc: 1652044,
  HIMSc: 1773751, TTWOc: 946581, BEc: 1664703, MCDc: 63908, WDCc: 106040, SNDKc: 2023554,
};
export const canCall = (symbol: string) => symbol in SEC_CIK;

export type SecFact = { start?: string; end: string; val: number; form?: string };
const DAY = 86_400_000;
const t = (d: string) => Date.parse(d.slice(0, 10) + "T00:00:00Z");
const days = (f: SecFact) => (f.start ? (t(f.end) - t(f.start)) / DAY : 0);

/**
 * Quarterly revenue from SEC XBRL facts. Uses a ~3-month fact ending near quarterEnd; for a fiscal Q4
 * (only reported inside the annual 10-K) it takes the full year minus the 9-month year-to-date.
 */
export function quarterFromSec(facts: SecFact[], quarterEnd: string): number | null {
  const near = (f: SecFact) => Math.abs(t(f.end) - t(quarterEnd)) <= 20 * DAY;
  const q = facts.find((f) => near(f) && days(f) >= 80 && days(f) <= 100);
  if (q) return q.val;
  const fy = facts.find((f) => near(f) && days(f) >= 350 && days(f) <= 380);
  if (!fy?.start) return null;
  const nine = facts.find((f) => f.start && Math.abs(t(f.start) - t(fy.start!)) <= 5 * DAY && days(f) >= 260 && days(f) <= 285);
  return nine ? fy.val - nine.val : null;
}
