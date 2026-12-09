/**
 * Chainlink NAV feeds for Coinbase tokenized stocks follow 24/5 US equity hours (docs.base.org), i.e. they
 * publish from Sunday evening to Friday evening US/Eastern and hold their last value over the weekend and
 * on market holidays. Holidays are not modelled; the app also shows the measured age of the NAV value.
 */
export function navFeedExpectedLive(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wd = get("weekday");
  const mins = (Number(get("hour")) % 24) * 60 + Number(get("minute"));
  const evening = 20 * 60; // 8pm ET
  if (wd === "Sat") return false;
  if (wd === "Fri") return mins < evening;
  if (wd === "Sun") return mins >= evening;
  return true;
}
