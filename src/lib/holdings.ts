import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import type { Holding } from "@/lib/core/overlap";

export type Portfolio = { house: string; houseName: string; id: string; name: string; holdings: Holding[]; amfiCodes?: number[]; variants?: Omit<SchemeVariant, "portfolioId" | "available">[]; portfolioDate?: string | null; sourceUrl?: string | null };
export type SchemeVariant = { id: string; portfolioId: string | null; name: string; parentName: string; houseName: string; plan: string; option: string; code: string; category: string; available: boolean; reportingDate?: string | null; sourceUrl?: string | null };

const FOLDER = path.join(process.cwd(), "ingestion", "holdings", "work", "out");
let cache: { file: string; changed: number; month: string; schemes: Portfolio[] } | null = null;
let variantCache: { changed: number; rows: Omit<SchemeVariant, "portfolioId" | "available">[] } | null = null;

function csvRow(line: string) {
  const fields: string[] = []; let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && line[i + 1] === '"' && quoted) { value += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) { fields.push(value); value = ""; }
    else value += c;
  }
  fields.push(value); return fields;
}

/** Available AMFI plan/option rows, mapped to the holdings portfolio only when its code list contains that exact scheme code. */
export async function getSchemeVariants(schemes: Portfolio[]) {
  if (schemes.some(s => s.variants?.length)) {
    return schemes.flatMap(s => (s.variants ?? []).map(row => ({ ...row, portfolioId: s.id, available: holdsShares(s), reportingDate: s.portfolioDate ?? null, sourceUrl: s.sourceUrl ?? null })));
  }
  const file = path.join(process.cwd(), "ingestion", "holdings", "work", "data", "amfi-funds.csv");
  const changed = (await stat(file).catch(() => null))?.mtimeMs;
  if (changed === undefined) return [] as SchemeVariant[];
  if (!variantCache || variantCache.changed !== changed) {
    const text = await readFile(file, "utf8");
    const lines = text.split(/\r?\n/);
    const rows = lines.slice(1).flatMap(line => {
      if (!line.trim()) return [];
      const [code, fullName, houseName, category] = csvRow(line);
      const parts = (fullName ?? "").split(";").map(x => x.trim());
      if (!code || !parts[0]) return [];
      const planText = parts.find(x => /\b(direct|regular)\b/i.test(x)) ?? "Plan not stated";
      const plan = /direct/i.test(planText) ? "Direct" : /regular/i.test(planText) ? "Regular" : planText;
      // The first part is the fund's name, already shown on its own.
      const option = parts.slice(1).filter(x => x !== planText).join(" ") || "Option not stated";
      return [{ id: code, name: fullName, parentName: parts[0], houseName: houseName ?? "", plan, option, code, category: category ?? "" }];
    });
    variantCache = { changed, rows };
  }
  const portfolioByCode = new Map<string, Portfolio>();
  for (const scheme of schemes) for (const code of scheme.amfiCodes ?? []) portfolioByCode.set(String(code), scheme);
  return variantCache.rows.map(row => {
    const portfolio = portfolioByCode.get(row.code);
    return { ...row, portfolioId: portfolio?.id ?? null, available: !!portfolio && holdsShares(portfolio), reportingDate: portfolio?.portfolioDate ?? null, sourceUrl: portfolio?.sourceUrl ?? null };
  });
}

/**
 * The newest month saved by `npm run holdings`, read from this computer.
 * A deployed app will need these in the database instead. Server code only.
 */
/**
 * The newest holdings available. A snapshot saved on this computer by `npm run holdings` is used
 * unless the shared database has a newer month, or this computer has none. Server code only.
 */
export async function getPortfolios(): Promise<{ month: string; schemes: Portfolio[]; source: string } | null> {
  const local = await fromFiles();
  const db = await createClient();
  if (db) {
    try {
      // Rows without an asset type cannot be told apart from debt or cash, so they do not count.
      const { data } = await db.from("current_fund_holdings").select("portfolio_date").in("asset_type", ["Equity", "Foreign Equity"]).order("portfolio_date", { ascending: false }).limit(1);
      const newest = String(data?.[0]?.portfolio_date ?? "").slice(0, 7);
      if (newest && (!local || newest > local.month)) return (await fromDatabase(db)) ?? local;
    } catch {
      // The files on this computer still work if the database cannot be read.
    }
  }
  return local;
}

async function fromDatabase(db: NonNullable<Awaited<ReturnType<typeof createClient>>>) {
      const [rows, funds] = await Promise.all([
        fetchAll<any>((from, to) => db.from("current_fund_holdings").select("scheme_id,portfolio_date,quantity,market_value,portfolio_weight,source_url,asset_type,stock:stocks(isin,name,sector_id)").range(from, to)),
        fetchAll<any>((from, to) => db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name,category,plan_type,option_type,amc_id,amc:amcs(name)").order("scheme_code").range(from, to)),
      ]);
      if (rows.length) {
        const sectorIds = [...new Set(rows.map(r => r.stock?.sector_id).filter(Boolean))];
        const sectors = sectorIds.length ? await fetchAll<any>((from, to) => db.from("sectors").select("id,name").range(from, to)) : [];
        const sectorNames = new Map(sectors.map((s: any) => [s.id, s.name]));
        const grouped = new Map<string, any[]>();
        for (const row of rows) grouped.set(row.scheme_id, [...(grouped.get(row.scheme_id) ?? []), row]);
        const schemes = funds.map((fund: any) => {
          const positions = grouped.get(fund.id) ?? [];
          const plan = fund.plan_type ?? "Plan not stated", option = fund.option_type ?? "Option not stated";
          const parentName = String(fund.scheme_name).replace(/\s*[-–]\s*(direct|regular)\s+plan\b.*$/i, "").trim();
          const variants = [{ id: String(fund.scheme_code), name: fund.scheme_name, parentName, houseName: fund.amc?.name ?? "Fund house not stated", plan, option, code: String(fund.scheme_code), category: fund.category ?? "" }];
          return { house: fund.amc_id ?? "unknown", houseName: fund.amc?.name ?? "Fund house not stated", id: fund.id, name: fund.scheme_name,
            amfiCodes: [Number(fund.scheme_code)], variants,
            holdings: positions.map((r: any) => ({ name: r.stock?.name ?? "Unknown holding", isin: r.stock?.isin ?? "", industry: sectorNames.get(r.stock?.sector_id), asset: r.asset_type ?? "", weight: Number(r.portfolio_weight ?? 0) })),
            portfolioDate: positions[0]?.portfolio_date ?? null, sourceUrl: positions[0]?.source_url ?? null };
        });
        if (schemes.length) return { month: String(schemes.map(s => s.portfolioDate).filter(Boolean).sort().at(-1) ?? "").slice(0, 7), schemes, source: "Supabase" };
      }
  return null;
}

async function fromFiles() {
  const file = (await readdir(FOLDER).catch(() => [])).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort().pop();
  if (!file) return null;
  const full = path.join(FOLDER, file);
  const changed = (await stat(full)).mtimeMs;
  if (cache?.file !== file || cache.changed !== changed) {
    const data = JSON.parse(await readFile(full, "utf8")) as { month: string; schemes: (Portfolio & { source?: string })[] };
    cache = { file, changed, month: data.month, schemes: data.schemes.map(s => ({ ...s, portfolioDate: `${data.month}-01`, sourceUrl: s.source ?? null })) };
  }
  return cache ? { ...cache, source: "Local files" } : null;
}

export const holdsShares = (p: Portfolio) => p.holdings.some((h) => (h.asset === "Equity" || h.asset === "Foreign Equity") && h.isin && h.weight > 0);
