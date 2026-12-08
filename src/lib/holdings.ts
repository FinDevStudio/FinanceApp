import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Holding } from "@/lib/core/overlap";

export type Portfolio = { house: string; houseName: string; id: string; name: string; holdings: Holding[] };

const FOLDER = path.join(process.cwd(), "ingestion", "holdings", "work", "out");
let cache: { file: string; changed: number; month: string; schemes: Portfolio[] } | null = null;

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
