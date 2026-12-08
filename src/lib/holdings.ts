import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Holding } from "@/lib/core/overlap";

export type Portfolio = { house: string; houseName: string; id: string; name: string; holdings: Holding[]; amfiCodes?: number[] };
export type SchemeVariant = { id: string; portfolioId: string | null; name: string; parentName: string; houseName: string; plan: string; option: string; code: string; category: string; available: boolean };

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
      const option = parts.filter(x => x !== planText).join(" ") || "Option not stated";
      return [{ id: code, name: fullName, parentName: parts[0], houseName: houseName ?? "", plan, option, code, category: category ?? "" }];
    });
    variantCache = { changed, rows };
  }
  const portfolioByCode = new Map<string, Portfolio>();
  for (const scheme of schemes) for (const code of scheme.amfiCodes ?? []) portfolioByCode.set(String(code), scheme);
  return variantCache.rows.map(row => {
    const portfolio = portfolioByCode.get(row.code);
    return { ...row, portfolioId: portfolio?.id ?? null, available: !!portfolio && holdsShares(portfolio) };
  });
}

/**
 * The newest month saved by `npm run holdings`, read from this computer.
 * A deployed app will need these in the database instead. Server code only.
 */
export async function getPortfolios() {
  const file = (await readdir(FOLDER).catch(() => [])).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort().pop();
  if (!file) return null;
  const full = path.join(FOLDER, file);
  const changed = (await stat(full)).mtimeMs;
  if (cache?.file !== file || cache.changed !== changed) {
    const data = JSON.parse(await readFile(full, "utf8")) as { month: string; schemes: Portfolio[] };
    cache = { file, changed, month: data.month, schemes: data.schemes };
  }
  return cache;
}

export const holdsShares = (p: Portfolio) => p.holdings.some((h) => (h.asset === "Equity" || h.asset === "Foreign Equity") && h.isin && h.weight > 0);
