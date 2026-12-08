import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { judge, type AlertRule } from "../src/lib/core/alerts.ts";
import { isGoldScheme, parseNavAll } from "../src/lib/core/amfi.ts";
import { goldPerGram } from "../src/lib/core/gold.ts";
import { fromApi, indiaToday, priceBand, stage } from "../src/lib/core/ipo.ts";
import { holdingsDue, isDue, latestSlot, SCHEDULE } from "../src/lib/core/schedule.ts";
import { overlap } from "../src/lib/core/overlap.ts";

const FILE = `Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date

Open Ended Schemes(Equity Scheme - Large Cap Fund)

360 ONE Mutual Fund

101;INF0001;-;360 ONE Large Cap Fund;Direct Plan;Growth;12.50;07-Dec-2026
102;INF0002;INF0003;360 ONE Large Cap Fund;Regular Plan;IDCW;11.00;07-Dec-2026
103;INF0004;-;Broken price;Direct Plan;Growth;N.A.;07-Dec-2026

Open Ended Schemes(Other Scheme - Gold ETF)

SBI Mutual Fund

201;INF0005;-;SBI Gold ETF;;;98.1;04-Dec-2026
`;

test("reads the AMFI file: headings, plans, ISINs and gold funds", () => {
  const rows = parseNavAll(FILE);
  assert.deepEqual(rows.map((r) => r.scheme_code), [101, 102, 201]);
  assert.equal(rows[0].amc_name, "360 ONE Mutual Fund");
  assert.equal(rows[0].scheme_type, "Equity Scheme");
  assert.equal(rows[0].category, "Large Cap Fund");
  assert.equal(rows[0].nav_date, "2026-12-07");
  assert.equal(rows[0].isin_growth, "INF0001");
  assert.equal(rows[1].option_type, "IDCW");
  assert.equal(rows[1].isin_dividend_payout, "INF0002");
  assert.equal(rows[1].isin_dividend_reinvestment, "INF0003");
  assert.equal(rows[2].track_history, true);
  assert.equal(rows[0].track_history, false);
  assert.equal(isGoldScheme("Golden Opportunities Fund"), false);
});

test("calculates gold per gram and rejects nonsense", () => {
  const price = goldPerGram(311034.768, 15); // 10,000 per gram before duty
  assert.equal(price.price_24k, 11500);
  assert.equal(price.price_22k, 10534);
  assert.throws(() => goldPerGram(3800));
  assert.throws(() => goldPerGram(Number.NaN));
});

const rule = (over: Partial<AlertRule>): AlertRule => ({ kind: "below", target: null, percent: null, every_days: null, reference_value: null, is_met: false, last_sent_at: null, ...over });
const now = new Date("2026-12-08T03:30:00Z");

test("target alerts send once per crossing", () => {
  const r = rule({ kind: "below", target: 90 });
  assert.equal(judge(r, 95, now).send, false);
  const hit = judge(r, 90, now);
  assert.equal(hit.send, true);
  assert.deepEqual(hit.afterSend, { is_met: true });
  assert.equal(judge({ ...r, is_met: true }, 85, now).send, false);
  assert.deepEqual(judge({ ...r, is_met: true }, 95, now).keep, { is_met: false });
  assert.equal(judge(rule({ kind: "above", target: 100 }), 101, now).send, true);
});

test("drop alerts measure from the highest price since they were set", () => {
  const r = rule({ kind: "drop", percent: 5, reference_value: 100 });
  assert.deepEqual(judge(r, 120, now).keep, { reference_value: 120 });
  assert.equal(judge({ ...r, reference_value: 120 }, 115, now).send, false);
  const hit = judge({ ...r, reference_value: 120 }, 114, now);
  assert.equal(hit.send, true);
  assert.deepEqual(hit.afterSend, { reference_value: 114 });
});

test("periodic alerts wait for their interval, with a little slack", () => {
  const r = rule({ kind: "periodic", every_days: 1 });
  assert.equal(judge(r, 1, now).send, true);
  assert.equal(judge({ ...r, last_sent_at: "2026-12-08T00:00:00Z" }, 1, now).send, false);
  assert.equal(judge({ ...r, last_sent_at: "2026-12-07T03:35:00Z" }, 1, now).send, true);
  assert.equal(judge({ ...r, every_days: 7, last_sent_at: "2026-12-05T03:30:00Z" }, 1, now).send, false);
});

test("maps an IPO and never wipes a saved subscription figure", () => {
  assert.deepEqual(priceBand("₹1,095 - ₹1,150"), [1095, 1150]);
  assert.deepEqual(priceBand(null), [null, null]);
  const row = fromApi({ id: "a", name: "Test Ltd", type: "SME", startDate: "2026-12-08", endDate: "2026-12-10", priceRange: "95-100", minQty: 150, infoUrl: "javascript:alert(1)", schedule: [{ event: "Allotment finalization", date: "2026-12-11" }] })!;
  assert.equal(row.kind, "SME");
  assert.equal(row.allotment_date, "2026-12-11");
  assert.equal(row.info_url, null);
  assert.equal("sub_total" in row, false);
  assert.equal(fromApi({ id: "b", name: "Bond", type: "DEBT" }), null);
});

test("works out IPO stage by the Indian date", () => {
  assert.equal(indiaToday(new Date("2026-12-07T20:00:00Z")), "2026-12-08");
  const ipo = { open_date: "2026-12-08", close_date: "2026-12-10", listing_date: "2026-12-15" };
  assert.equal(stage(ipo, "2026-12-07"), "upcoming");
  assert.equal(stage(ipo, "2026-12-10"), "open");
  assert.equal(stage(ipo, "2026-12-11"), "closed");
  assert.equal(stage(ipo, "2026-12-15"), "listed");
});

test("the local scheduler runs on time, once, and catches up after sleep", () => {
  const at = (time: string) => Date.parse(`2026-12-08T${time}:00+05:30`);
  const ran = (time: string, failed = false) => ({ at: at(time), failed });
  assert.equal(latestSlot(SCHEDULE.gold, at("12:00")), at("11:30"));
  assert.equal(latestSlot(SCHEDULE.nav, at("08:00")), Date.parse("2026-12-07T23:30:00+05:30"));
  assert.equal(isDue(SCHEDULE.gold, at("11:29"), ran("09:00"), true), false);
  assert.equal(isDue(SCHEDULE.gold, at("11:30"), ran("09:00"), true), true);
  assert.equal(isDue(SCHEDULE.gold, at("11:31"), ran("11:30"), true), false);
  // Asleep all afternoon: one run on waking, not three.
  assert.equal(isDue(SCHEDULE.gold, at("18:00"), ran("11:30"), true), true);
  assert.equal(isDue(SCHEDULE.gold, at("18:01"), ran("18:00"), true), false);
  assert.equal(isDue(SCHEDULE.gold, at("11:35"), ran("11:30", true), true), false);
  assert.equal(isDue(SCHEDULE.gold, at("11:40"), ran("11:30", true), true), true);
  assert.equal(isDue(SCHEDULE.ipo, at("12:50"), ran("12:30", true), false), false);
  assert.equal(isDue(SCHEDULE.nav, at("08:00"), null, true), true);
});

test("overlap adds the smaller weight of every share two funds both hold", () => {
  const h = (isin: string, weight: number, asset = "Equity") => ({ name: isin, isin, asset, weight });
  const a = [h("HDFC", 8), h("INFY", 5), h("TCS", 4), h("GSEC", 20, "Debt"), h("", 3, "Cash")];
  const b = [h("HDFC", 5), h("INFY", 7), h("RIL", 9), h("GSEC", 20, "Debt")];
  const result = overlap(a, b);
  assert.equal(result.percent, 10);
  assert.deepEqual(result.common.map((c) => c.isin), ["HDFC", "INFY"]);
  assert.equal(overlap(a, a).percent, 17);
  assert.equal(overlap(a, []).percent, 0);
  // The same company listed twice in a file counts once, with both amounts.
  assert.equal(overlap([h("X", 2), h("X", 3)], [h("X", 4)]).percent, 4);
});

test("holdings are looked for once a day in the first half of the month", () => {
  const at = (day: string, time: string) => Date.parse(`2026-12-${day}T${time}:00+05:30`);
  assert.equal(holdingsDue(at("08", "10:00"), null), "2026-12-08");
  assert.equal(holdingsDue(at("08", "18:00"), "2026-12-08"), null);
  assert.equal(holdingsDue(at("09", "09:29"), "2026-12-08"), null);
  assert.equal(holdingsDue(at("01", "12:00"), null), null);
  assert.equal(holdingsDue(at("16", "12:00"), null), "2026-12-16");
  assert.equal(holdingsDue(at("17", "12:00"), null), null);
});

test("a company with Future in its name is a share, not a futures contract", () => {
  const { fhAsset_ } = createRequire(import.meta.url)("../ingestion/holdings/vendor/src/core.js");
  const type = (name: string, head = "") => fhAsset_({ name, head, isin: "INE0LRY01011", w: 1 });
  assert.equal(type("QUADRANT FUTURE TEK LIMITED"), "Equity");
  assert.equal(type("Reliance Industries Limited November 2026 Future"), "Derivative");
  assert.equal(type("Bharti Airtel Ltd.", "Index / Stock Futures"), "Derivative");
});
