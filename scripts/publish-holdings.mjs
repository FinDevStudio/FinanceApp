// Publish one locally parsed holdings snapshot to the shared Supabase database.
// Usage: npm run holdings:publish -- 2026-10
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^("|')(.*)\1$/, "$2");
  }
}

const month = process.argv[2];
if (!month || !/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5)) > 12 || Number(month.slice(5)) < 1) {
  console.error("Usage: npm run holdings:publish -- YYYY-MM");
  process.exit(2);
}
const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env.");
  process.exit(2);
}

const input = path.join("ingestion", "holdings", "work", "out", `${month}.json`);
if (!existsSync(input)) {
  console.error(`No parsed holdings snapshot found at ${input}. Run npm run holdings -- ${month} first.`);
  process.exit(2);
}
const snapshot = JSON.parse(readFileSync(input, "utf8"));
if (snapshot.month !== month || !Array.isArray(snapshot.schemes)) throw new Error("The holdings snapshot has an unexpected format.");

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const schemesResult = await db.from("mutual_fund_schemes").select("id,scheme_code");
if (schemesResult.error) throw new Error(`Could not read the AMFI scheme master: ${schemesResult.error.message}`);
const schemeByCode = new Map((schemesResult.data ?? []).map((row) => [String(row.scheme_code), row.id]));

const positionsByIsin = new Map();
const sectors = new Set();
for (const portfolio of snapshot.schemes) for (const holding of portfolio.holdings ?? []) {
  const isin = String(holding.isin ?? "").trim().toUpperCase();
  if (!isin) continue;
  const industry = String(holding.industry ?? "").trim() || null;
  if (industry) sectors.add(industry);
  if (!positionsByIsin.has(isin)) positionsByIsin.set(isin, { isin, name: holding.name || isin, industry });
}

const sectorRows = [...sectors].map((name) => ({ name }));
for (let i = 0; i < sectorRows.length; i += 500) {
  const { error } = await db.from("sectors").upsert(sectorRows.slice(i, i + 500), { onConflict: "name", ignoreDuplicates: true });
  if (error) throw new Error(`Could not save holdings sector labels: ${error.message}`);
}
const sectorResult = await db.from("sectors").select("id,name");
if (sectorResult.error) throw new Error(`Could not read holdings sector labels: ${sectorResult.error.message}`);
const sectorByName = new Map((sectorResult.data ?? []).map((row) => [row.name, row.id]));

const stockRows = [...positionsByIsin.values()].map((row) => ({ isin: row.isin, name: row.name, sector_id: row.industry ? sectorByName.get(row.industry) ?? null : null }));
for (let i = 0; i < stockRows.length; i += 500) {
  const { error } = await db.from("stocks").upsert(stockRows.slice(i, i + 500), { onConflict: "isin" });
  if (error) throw new Error(`Could not save holdings securities: ${error.message}`);
}
const stockByIsin = new Map();
for (let i = 0; i < stockRows.length; i += 500) {
  const batch = stockRows.slice(i, i + 500).map((row) => row.isin);
  const { data, error } = await db.from("stocks").select("id,isin").in("isin", batch);
  if (error) throw new Error(`Could not map holdings securities: ${error.message}`);
  for (const row of data ?? []) stockByIsin.set(row.isin, row.id);
}

const date = `${month}-01`;
const jobs = [];
let unmappedSchemes = 0;
for (const portfolio of snapshot.schemes) {
  const holdings = (portfolio.holdings ?? []).flatMap((holding) => {
    const isin = String(holding.isin ?? "").trim().toUpperCase();
    const stockId = stockByIsin.get(isin);
    if (!stockId) return [];
    return [{ stock_id: stockId, portfolio_weight: Number(holding.weight), asset_type: String(holding.asset ?? "").trim() || null }];
  });
  if (!holdings.length) continue;
  for (const code of portfolio.amfiCodes ?? []) {
    const schemeId = schemeByCode.get(String(code));
    if (!schemeId) { unmappedSchemes++; continue; }
    jobs.push({ schemeId, source: String(portfolio.source || "https://www.amfiindia.com/").slice(0, 1000), holdings });
  }
}

let cursor = 0, written = 0, stale = 0;
const workers = Array.from({ length: 8 }, async () => {
  while (cursor < jobs.length) {
    const job = jobs[cursor++];
    const { data, error } = await db.rpc("replace_current_fund_holdings", {
      p_scheme_id: job.schemeId, p_portfolio_date: date, p_source_url: job.source, p_holdings: job.holdings,
    });
    if (error) throw new Error(`Could not publish a scheme portfolio: ${error.message}`);
    if (data === -1) stale++;
    else written += 1;
  }
});
await Promise.all(workers);
console.log(JSON.stringify({ month, portfoliosPublished: written, staleSnapshotsSkipped: stale, unmappedAmfiCodes: unmappedSchemes, securityIsins: stockRows.length }, null, 2));
