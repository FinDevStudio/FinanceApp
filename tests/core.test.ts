import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { judge, type AlertRule } from "../src/lib/core/alerts.ts";
import { isGoldScheme, parseNavAll } from "../src/lib/core/amfi.ts";
import { goldPerGram } from "../src/lib/core/gold.ts";
import { canonicalIpoKey, fromApi, indiaToday, priceBand, stage } from "../src/lib/core/ipo.ts";
import { holdingsDue, isDue, latestSlot, SCHEDULE } from "../src/lib/core/schedule.ts";
import { analyzePortfolio, analyzeWeightedPortfolio, overlap } from "../src/lib/core/overlap.ts";
import { historicalPortfolio, portfolioAlerts, simulateInvestments } from "../src/lib/core/portfolio-lab.ts";
import { calculateXirr, classifyCasTransaction, holdingReturns, matchAmfiScheme, normalizeCasTransaction, reconcileUnits } from "../src/lib/core/cas.ts";
import { casTotals, parseCasHoldings } from "../src/lib/core/cas-holdings.ts";
import { CasPdfError, extractCasPdf } from "../src/lib/cas/pdf.ts";
import { enrichNseIpos, normalizeExchangeRow, parseNseCategories } from "../src/lib/jobs/sources.ts";
import { matchGmp, parseGmpPayload } from "../src/lib/jobs/gmp.ts";
import { normalizeGdelt } from "../src/lib/news-normalize.ts";
import { dueReminder, reminderLine } from "../src/lib/core/reminders.ts";
import { isAdminUser } from "../src/lib/core/roles.ts";
import { safeReturnPath } from "../src/lib/core/return-to.ts";
import { dutyOn, oneADay } from "../src/lib/core/gold.ts";
import { estimateCard, validateCardDataset, type CardAdvisorCard } from "../src/lib/credit-cards/core.ts";

function textPdf(text: string) {
  const body = `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n", offsets = [0];
  for (let i = 0; i < objects.length; i++) { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`; }
  const xref = Buffer.byteLength(pdf); pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "binary");
}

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

test("normalizes CAS transactions and reconciles units without forcing unsupported rows", () => {
  assert.equal(classifyCasTransaction("SIP Purchase"), "purchase");
  assert.equal(classifyCasTransaction("Switch Out to another scheme"), "switch_out");
  assert.equal(classifyCasTransaction("IDCW reinvestment"), "dividend_reinvestment");
  const txns = [
    normalizeCasTransaction({ date: "2025-01-01", description: "SIP Purchase", units: 10, amount: 100, nav: 10 }),
    normalizeCasTransaction({ date: "2025-02-01", description: "Redemption", units: 2, amount: 24, nav: 12 }),
    normalizeCasTransaction({ date: "2025-03-01", description: "Unclassified adjustment", units: 1 }),
  ];
  assert.deepEqual(reconcileUnits(5, 13, txns), { calculatedClosing: 13, difference: 0, reconciled: false, excluded: 1, reason: "1 transaction(s) lacked supported unit effects." });
  assert.throws(() => normalizeCasTransaction({ date: "01-01-2025", description: "Purchase" }));
});

test("matches CAS schemes by exact identity and leaves multiple variants unresolved", () => {
  const schemes = [
    { code: "1", name: "Acme Equity Fund", amc: "Acme Mutual Fund", isin: "INF0001", plan: "Direct", option: "Growth" },
    { code: "2", name: "Acme Equity Fund", amc: "Acme Mutual Fund", isin: "INF0002", plan: "Regular", option: "Growth" },
  ];
  assert.equal(matchAmfiScheme({ isin: "inf0001", name: "Unknown" }, schemes).candidates[0].scheme.code, "1");
  assert.equal(matchAmfiScheme({ name: "Acme Equity Fund", amc: "Acme Mutual Fund" }, schemes).status, "ambiguous");
  assert.equal(matchAmfiScheme({ name: "Acme Equity Fund", amc: "Acme Mutual Fund", plan: "Direct", option: "Growth" }, schemes).status, "matched");
});

test("calculates XIRR and statement valuation only when source values are sufficient", () => {
  const rate = calculateXirr([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 110 }]);
  assert.ok(rate !== null && Math.abs(rate - 0.0997) < 0.002);
  assert.equal(calculateXirr([{ date: "2025-01-01", amount: -100 }]), null);
  assert.deepEqual(holdingReturns(10, 12, 100), { marketValue: 120, gain: 20, absoluteReturnPercent: 20 });
  assert.equal(holdingReturns(10, null, 100).marketValue, null);
});

test("extracts actual text from a PDF in memory and rejects non-PDF inputs", async () => {
  const result = await extractCasPdf(textPdf("CAMS Consolidated Account Statement"));
  assert.equal(result.provider, "CAMS");
  assert.equal(result.pageCount, 1);
  assert.match(result.text, /CAMS Consolidated Account Statement/);
  await assert.rejects(() => extractCasPdf(Buffer.from("not a pdf")), (error: unknown) => error instanceof CasPdfError && error.code === "invalid_pdf");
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
  assert.equal(stage(ipo, "2026-12-15"), "awaiting_listing"); // expected date is not confirmation
  assert.equal(stage({...ipo,listing_confirmed_at:"2026-12-15T05:00:00Z"}, "2026-12-15"), "recently_listed");
  assert.equal(stage({...ipo,listing_confirmed_at:"2026-10-01T05:00:00Z"}, "2026-12-01"), "historical");
  assert.equal(stage({...ipo,issue_status:"cancelled"}, "2026-12-08"), "cancelled");
});

test("canonical IPO identity prefers valid ISIN and safely falls back to name plus issue date",()=>{
  assert.equal(canonicalIpoKey({isin:"ine123456789",name:"Test Ltd",open_date:"2026-12-01"}),"isin:INE123456789");
  assert.equal(canonicalIpoKey({name:"  Test   & Co. Limited ",open_date:"2026-12-01"}),"issue:test co limited:2026-12-01");
  assert.equal(canonicalIpoKey({name:"Test Ltd"}),null);
});

test("normalizes exchange IPO records without inventing unavailable figures",()=>{
  const row=normalizeExchangeRow({companyName:"Example Industries Ltd",issueStartDate:"10-Dec-2026",issueEndDate:"12-Dec-2026",priceBand:"₹120 - ₹126",lotSize:"100",isin:"INE123456789",categoryDetails:[{category:"Retail",bidQuantity:1200,offeredQuantity:1000,subscription:1.2}]},"NSE");
  assert.equal(row?.name,"Example Industries Ltd");
  assert.equal(row?.startDate,"2026-12-10");
  assert.equal(row?.priceRange,"120-126");
  assert.equal(row?.minQty,100);
  assert.equal(row?.issueSizeValue,null);
  assert.equal(row?.subscriptionCategories?.[0]?.multiple,1.2);
});

test("parses NSE category multiples from demand and offered quantities, including NII subcategories",()=>{
  const all=parseNseCategories({data:{investorCategories:[
    {categoryName:"QIB",bidQuantity:"1200",offeredQuantity:"100"},
    {categoryName:"sNII",bidQuantity:"400",offeredQuantity:"100"},
    {categoryName:"bNII",bidQuantity:"600",offeredQuantity:"100"},
    {categoryName:"RII",subscriptionMultiple:"5.5"},
  ]}});
  assert.equal(all.find(x=>x.category==="QIB")?.multiple,12);
  assert.equal(all.find(x=>x.category==="NII")?.multiple,5);
  assert.equal(all.find(x=>x.category==="RII")?.multiple,5.5);
  assert.deepEqual(parseNseCategories({categories:[{category:"QIB",subscriptionMultiple:3}]}).map(x=>x.category),["QIB"]);
});

test("NSE detail enriches available fields, tolerates failed symbols and preserves listing data",async()=>{
  const items=[normalizeExchangeRow({companyName:"Alpha Ltd",symbol:"ALPHA",issueStartDate:"10-Dec-2026",priceRange:"100-110"},"NSE")!,normalizeExchangeRow({companyName:"Beta Ltd",symbol:"BETA"},"NSE")!];
  const result=await enrichNseIpos(items,{delayMs:300,request:async url=>{if(url.endsWith("BETA"))throw new Error("temporary failure");return {data:{lotSize:50,issueSchedule:[{event:"Basis of Allotment",date:"15-Dec-2026"},{event:"Listing",date:"18-Dec-2026"}],categories:[{category:"QIB",subscriptionMultiple:2.5}]}};}});
  assert.equal(result.attempted,2);assert.equal(result.successful,1);assert.equal(result.failed.length,1);
  assert.equal(result.items[0]?.minQty,50);assert.equal(result.items[0]?.schedule?.[0]?.date,"2026-12-15");assert.equal(result.items[0]?.listingDate,"2026-12-18");
  assert.equal(result.items[0]?.subscriptionCategories?.[0]?.multiple,2.5);
  assert.equal(result.items[1]?.minQty,null);
});

test("maps the live NSE ipo-detail response layout without confusing lot size or category quantities",async()=>{
  const ipo=normalizeExchangeRow({companyName:"Gujarat Victory Forgings Limited",symbol:"GUJVICTORY",issueStartDate:"07-Dec-2026",issueEndDate:"09-Dec-2026",priceRange:"142-152"},"NSE")!;
  const response={issueInfo:{dataList:[{title:"Bid Lot",value:"98 Equity Shares and in multiples thereof"},{title:"Minimum Order Quantity",value:"98 Equity Shares"},{title:"Tentative Date of Allotment",value:"10-Dec-2026"},{title:"Tentative Date of Listing",value:"12-Dec-2026"}]},activeCat:{dataList:[{category:"Qualified Institutional Buyers(QIBs)",noOfShareOffered:"3700000",noOfSharesBid:"2761836",noOfTotalMeant:"0.746442"},{category:"Non Institutional Investors",noOfShareOffered:"2775000",noOfSharesBid:"11064984",noOfTotalMeant:"3.98738"},{category:"Retail Individual Investors(RIIs)",noOfShareOffered:"6475000",noOfSharesBid:"7842744",noOfTotalMeant:"1.21123"}]},bidDetails:[{category:"Qualified Institutional Buyers(QIBs)",noOfSharesOffered:"3700000",noOfTime:"0.3778",noOfsharesBid:"1398068"}]};
  const result=await enrichNseIpos([ipo],{request:async()=>response});const enriched=result.items[0]!;
  assert.equal(enriched.minQty,98);assert.equal(enriched.schedule?.[0]?.date,"2026-12-10");assert.equal(enriched.listingDate,"2026-12-12");
  assert.equal(enriched.subscriptionCategories?.find(x=>/QIB/.test(x.category))?.multiple,0.746442);
  assert.equal(enriched.subscriptionCategories?.find(x=>/Non Institutional/.test(x.category))?.multiple,3.98738);
  assert.equal(enriched.subscriptionCategories?.find(x=>/Retail/.test(x.category))?.multiple,1.21123);
  const row=fromApi(enriched)!;assert.equal(row.min_amount,13916);assert.equal(row.sub_qib,0.746442);assert.equal(row.sub_nii,3.98738);assert.equal(row.sub_retail,1.21123);
});

test("GMP values require an unambiguous identity and preserve absent percentage",()=>{
  const values=parseGmpPayload([{name:"Alpha Ltd",symbol:"ALPHA",gmp_amount:45,updated_at:"2026-12-09T00:00:00Z"},{name:"Beta Ltd",gmp:30,gmpPercentage:"12%"}],"test-provider");
  assert.equal(values[0]?.percentage,null);
  assert.equal(matchGmp({name:"Alpha Limited",symbol:"ALPHA"},values)?.amount,45);
  assert.equal(matchGmp({name:"Beta Ltd"},[...values,{...values[1]!,source:"duplicate"}]),null);
  assert.equal(matchGmp({name:"Unknown"},values),null);
});

test("parses IPO Guru nested GMP response",()=>{
  const values=parseGmpPayload({success:true,count:1,data:[{name:"Example Industries Ltd",slug:"example-industries-ipo",gmp:{price:"35",percentage:"29.17%",updated_at:"2026-12-09T10:00:00Z"}}]},"IPO Guru");
  assert.equal(values.length,1);
  assert.equal(values[0]?.amount,35);
  assert.equal(values[0]?.percentage,29.17);
  assert.equal(values[0]?.updatedAt,"2026-12-09T10:00:00Z");
  assert.equal(values[0]?.source,"IPO Guru");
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

test("multi-fund analysis computes equal-weight stock duplication without averaging pairwise scores", () => {
  const h = (isin: string, weight: number, industry = "Banks") => ({ name: isin, isin, asset: "Equity", weight, industry });
  const funds = [
    { id: "a", name: "A", holdings: [h("X", 10), h("A", 5)] },
    { id: "b", name: "B", holdings: [h("X", 6), h("B", 5)] },
    { id: "c", name: "C", holdings: [h("X", 2), h("C", 5)] },
  ];
  const result = analyzePortfolio(funds);
  const x = result.stocks.find(s => s.isin === "X")!;
  assert.equal(x.exposure, 6); // (10 + 6 + 2) / 3
  assert.equal(result.duplicatedExposure, 8 / 3); // (6 + 2) / 3 for X
  assert.equal(result.pairwise.length, 3);
  assert.equal(result.diversificationScore, 100 * (1 - (8 / 3) / 11));
  assert.equal(result.sectors.find(s => s.sector === "Banks")?.exposure, 11);
});

test("portfolio analysis handles identical funds and excludes debt and negative positions", () => {
  const holdings = [
    { name: "Share", isin: "ISIN-X", asset: "Equity", weight: 20, industry: "Tech" },
    { name: "Debt", isin: "ISIN-D", asset: "Debt", weight: 40 },
    { name: "Payable", isin: "", asset: "Cash", weight: -2 },
  ];
  const result = analyzePortfolio([{ id: "a", name: "A", holdings }, { id: "b", name: "B", holdings }]);
  assert.equal(result.pairwise[0].samePortfolio, true);
  assert.deepEqual(result.identicalPairs, [["a", "b"]]);
  assert.equal(result.equityExposure, 20);
  assert.equal(result.diversificationScore, 50);
});

test("market-value weighted exposure uses equity value, deduplicates ISINs and reports missing coverage", () => {
  const h = (isin: string, weight: number, asset = "Equity", industry?: string) => ({ name: isin, isin, asset, weight, industry });
  const result = analyzeWeightedPortfolio([
    { id: "large", name: "Large", marketValue: 1000, holdings: [h("X", 10, "Equity", "Banks"), h("X", 5, "Equity", "Banks"), h("BOND", 80, "Debt")] },
    { id: "small", name: "Small", marketValue: 500, holdings: [h("X", 20, "Equity", "Banks"), h("Y", 10, "Equity", "Tech")] },
    { id: "unknown", name: "Unknown", marketValue: 250, holdings: [] },
  ]);
  assert.equal(result.available, true);
  if (!result.available) return;
  assert.equal(result.totalEquityValue, 300); // 150 + 150, excludes the debt portion
  assert.deepEqual(result.unavailable, ["unknown"]);
  assert.equal(result.equityCoveragePct, 100 * 1500 / 1750); // covered scheme value / all known scheme value
  assert.equal(result.stocks.find(s => s.isin === "X")?.exposureValue, 250);
  assert.equal(result.stocks.find(s => s.isin === "X")?.exposurePct, 250 / 300 * 100);
  assert.equal(result.sectors.find(s => s.sector === "Banks")?.exposureValue, 250);
});

test("simulates lump sums and monthly SIPs with monthly compounding", () => {
  const flat = simulateInvestments([{ id: "a", amount: 1200, sip: 100 }], 12, 0);
  assert.equal(flat.invested, 2400);
  assert.equal(flat.value, 2400);
  assert.equal(flat.gain, 0);
  const lump = simulateInvestments([{ id: "a", amount: 1000, sip: 0 }], 12, 12);
  assert.ok(Math.abs(lump.value - 1120) < 0.01);
  assert.equal(lump.contributions[0].invested, 1000);
  const sipOnly = simulateInvestments([{ id: "a", amount: 0, sip: 100 }], 12, 12);
  const monthlyRate = 1.12 ** (1 / 12) - 1;
  assert.ok(Math.abs(sipOnly.value - 100 * (((1 + monthlyRate) ** 12 - 1) / monthlyRate) * (1 + monthlyRate)) < 0.01);
});

test("historical portfolio aligns exact common dates and calculates return and drawdown", () => {
  const result = historicalPortfolio([
    { id: "a", name: "A", navs: [{ date: "2024-01-01", nav: 10 }, { date: "2024-01-02", nav: 11 }, { date: "2024-01-03", nav: 9 }] },
    { id: "b", name: "B", navs: [{ date: "2024-01-01", nav: 20 }, { date: "2024-01-03", nav: 18 }] },
  ], { a: 50, b: 50 }, 3650);
  assert.deepEqual(result.points.map(p => p.date), ["2024-01-01", "2024-01-03"]);
  assert.equal(result.points[0].value, 100);
  assert.equal(result.points[1].value, 90);
  assert.ok(Math.abs((result.maxDrawdown ?? 0) + 10) < 1e-8);
  assert.equal(result.metrics.length, 2);
});

test("smart alerts report threshold evidence and disclosure age from month end", () => {
  const alerts = portfolioAlerts({
    funds: [{ id: "a", name: "Alpha", allocation: 60, holdingsCount: 2 }, { id: "b", name: "Beta", allocation: 40, holdingsCount: 1 }],
    stocks: [{ name: "Share X", exposure: 12, affected: ["Alpha"] }],
    sectors: [{ sector: "Banks", exposure: 28, affected: ["Alpha", "Beta"] }],
    overlaps: [{ a: "a", b: "b", percent: 70 }], month: "2026-10", now: new Date("2026-12-08T00:00:00Z"),
  });
  assert.ok(alerts.some(a => a.title.includes("Share X") && a.figure === "12.0%"));
  assert.ok(alerts.some(a => a.title.includes("Sector concentration")));
  assert.ok(alerts.some(a => a.title.includes("Limited diversification")));
  assert.ok(!alerts.some(a => a.title.includes("stale")));
  assert.ok(alerts.every(a => a.investigate && a.reportMonth === "2026-10"));
  const stale = portfolioAlerts({ funds: [], stocks: [], sectors: [], overlaps: [], month: "2026-10", now: new Date("2027-01-15T00:00:00Z") });
  assert.ok(stale.some(a => a.title.includes("stale") && a.severity === "high"));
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

test("GDELT headlines are cleaned, finance only, deduplicated and newest first", () => {
  const article = (title: string, seendate: string, url: string) => ({ title, seendate, url, domain: "www.example.com", socialimage: "" });
  const articles = normalizeGdelt({ articles: [
    article("Sensex rises 1 . 5 % as banks rally", "20261209T100000Z", "https://news.example/a"),
    article("Sensex rises 1.5% as banks rally!", "20261209T095900Z", "https://news.example/b"),
    article("Local weather forecast", "20261209T095800Z", "https://news.example/c"),
    article("Nifty ends higher", "20261209T110000Z", "https://news.example/d"),
    article("Rupee steady", "bad date", "https://news.example/e"),
    article("Gold price today", "20261209T090000Z", "javascript:alert(1)"),
  ] });
  assert.deepEqual(articles.map((a) => a.url), ["https://news.example/d", "https://news.example/a"]);
  assert.equal(articles[1].headline, "Sensex rises 1.5% as banks rally");
  assert.equal(articles[0].source, "example.com");
});

test("IPO closing reminders each have their own window", () => {
  const choice = { last_day: true, two_hours: true, half_hour: true, last_day_sent_at: null, two_hours_sent_at: null, half_hour_sent_at: null };
  const at = (time: string) => Date.parse(`2026-12-10T${time}:00+05:30`);
  assert.equal(dueReminder(choice, "2026-12-10", at("08:59")), null);
  assert.equal(dueReminder(choice, "2026-12-10", at("09:00")), "last_day");
  assert.equal(dueReminder(choice, "2026-12-10", at("15:00")), "two_hours");
  assert.equal(dueReminder(choice, "2026-12-10", at("16:30")), "half_hour");
  assert.equal(dueReminder(choice, "2026-12-10", at("17:00")), null);
  assert.equal(dueReminder({ ...choice, half_hour: false }, "2026-12-10", at("16:45")), null);
  assert.equal(dueReminder({ ...choice, two_hours_sent_at: "2026-12-10T09:30:00Z" }, "2026-12-10", at("15:30")), null);
  assert.equal(reminderLine("two_hours", "Example"), "Example IPO closes in about 2 hours (5 pm IST)");
});

test("only app_metadata makes an admin", () => {
  assert.equal(isAdminUser({ app_metadata: { role: "admin" } }), true);
  assert.equal(isAdminUser({ app_metadata: {}, user_metadata: { role: "admin" } } as { app_metadata: Record<string, unknown> }), false);
  assert.equal(isAdminUser(null), false);
});

test("post-auth return paths stay on this site", () => {
  assert.equal(safeReturnPath("/overlap?ids=1,2"), "/overlap?ids=1,2");
  assert.equal(safeReturnPath("//attacker.example"), "/start");
  assert.equal(safeReturnPath("https://attacker.example"), "/start");
  assert.equal(safeReturnPath("/\\\\attacker.example"), "/start");
});

test("past gold prices use the duty of their day, one per day", () => {
  assert.equal(dutyOn("2026-05-12"), 6);
  assert.equal(dutyOn("2026-05-13"), 15);
  assert.deepEqual(oneADay([{ captured_at: "2026-12-09T04:00:00Z" }, { captured_at: "2026-12-09T12:00:00Z" }, { captured_at: "2026-12-08T12:00:00Z" }]).map((r) => r.captured_at),
    ["2026-12-08T12:00:00Z", "2026-12-09T12:00:00Z"]);
});

test("credit card estimates never stack rates, count caps low and show net after fees", () => {
  const card: CardAdvisorCard = {
    cardKey: "sample-card", name: "Sample", issuer: "Sample Bank", annualFeeRs: 500, joiningFeeRs: 250, feeWaiverSpendRs: 10000,
    rewards: [
      { category: "base", ratePct: 1 },
      { category: "shopping", ratePct: 4 },
      { category: "dining", ratePct: 8, monthlyCapRs: 100 },
    ],
  };
  const estimate = estimateCard(card, { shopping: 1000, everyday: 500, dining: 1000 });
  assert.equal(estimate.monthlyRewards, 53);
  assert.equal(estimate.annualFee, 500);
  assert.equal(estimate.firstYearNet, -114);
  assert.equal(estimate.subsequentYearNet, 136);
  assert.equal(estimate.completeness, "partial");
  assert.ok(estimate.limits.some((item) => item.includes("cap is published")));
  assert.ok(estimate.limits.some((item) => item.includes("qualifying-spend rules")));
});

test("credit card source dataset validation rejects duplicate card keys", () => {
  const card = { cardKey: "same-card", name: "Card", issuer: "Bank", rewards: [] };
  assert.throws(() => validateCardDataset({ publisher: "CardAdvisor", license: "CC BY 4.0", version: "1", asOf: "2026-12-01", cards: [card, card] }), /repeats card key/);
});

test("reads balances from detailed and summary CAS layouts, and rejects figures that do not add up", () => {
  const detailed = [
    "Folio No: 12345678 / 90",
    "B92Z-Example Flexi Cap Fund - Direct Growth - ISIN: INF000A01AB1(Advisor: DIRECT)",
    "Opening Unit Balance: 0.000",
    "01-Jan-2025 SIP Purchase 10,000.00 100.000 100.0000 100.000",
    "01-Jul-2025 Redemption (2,400.00) (20.000) 120.0000 80.000",
    "Closing Unit Balance: 80.000 NAV on 01-Jan-2026: INR 130.0000 Total Cost Value: 8,000.00 Market Value on 01-Jan-2026: INR 10,400.00",
  ].join("\n");
  const read = parseCasHoldings(detailed);
  assert.equal(read.layout, "detailed");
  assert.deepEqual([read.holdings[0].units, read.holdings[0].value, read.holdings[0].cost, read.holdings[0].folio], [80, 10400, 8000, "••••7890"]);
  assert.equal(read.statementDate, "2026-01-01");
  const totals = casTotals(read.holdings);
  assert.equal(totals.gain, 2400);
  assert.ok(totals.xirrPercent! > 25 && totals.xirrPercent! < 35);

  const summary = "1234567/89 INF000A01AB1 Example Large Cap Fund 5,000.00 100.000 01-Jan-2026 60.0000 6,000.00 CAMS";
  const short = parseCasHoldings(summary);
  assert.equal(short.layout, "summary");
  assert.deepEqual([short.holdings[0].cost, short.holdings[0].value], [5000, 6000]);
  assert.equal(casTotals(short.holdings).xirrPercent, null);

  assert.equal(parseCasHoldings(summary.replace("6,000.00", "9,999.00")).holdings.length, 0);
});

test("credit card estimates read the published category names and fall back to the standard rate", () => {
  const card: CardAdvisorCard = {
    cardKey: "c", name: "C", issuer: "B", annualFeeRs: 0, joiningFeeRs: 0,
    rewards: [{ category: "DEFAULT", ratePct: 1 }, { category: "UTILITY_BILLS", ratePct: 2 }, { category: "DINING", ratePct: 10, merchants: "One app" }],
  };
  const estimate = estimateCard(card, { everyday: 1000, utilities: 1000, dining: 1000, fuel: 1000 });
  assert.equal(estimate.monthlyRewards, 10 + 20 + 10 + 10);
});

test("a listing price on or after the listing date counts as listed", () => {
  const issue = { open_date: "2026-12-03", close_date: "2026-12-07", listing_date: "2026-12-10" };
  assert.equal(stage({ ...issue, listing_price: 96 }, "2026-12-11"), "recently_listed");
  assert.equal(stage({ ...issue, listing_price: null }, "2026-12-11"), "awaiting_listing");
  assert.equal(stage({ ...issue, listing_price: 96, listing_date: "2026-12-20" }, "2026-12-11"), "closed");
});
