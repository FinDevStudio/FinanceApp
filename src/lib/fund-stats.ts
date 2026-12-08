import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { fetchAll } from "@/lib/fetch-all";

export const TYPE_LABELS = ["Equity", "Debt", "Hybrid", "Index, ETF and other", "Goal based"] as const;
export const PLAN_LABELS = ["Direct", "Regular", "Plan not stated"] as const;

export type FundStats = {
  total: number;
  amcs: string[];
  /** [type index, plan index, fund house index, number of funds] */
  groups: [number, number, number, number][];
};

type Row = { scheme_type: string | null; category: string | null; plan_type: string | null; amc: { name: string } | null };

function typeIndex(row: Row) {
  const text = row.scheme_type ?? row.category ?? "";
  if (/hybrid/i.test(text)) return 2;
  if (/solution|children|retirement|life cycle/i.test(text)) return 4;
  if (/index|etf|exchange|fund of funds|other/i.test(text)) return 3;
  if (/equity|elss|^growth$/i.test(text)) return 0;
  if (/debt|income|gilt|liquid/i.test(text)) return 1;
  return 3;
}

async function load(url: string, key: string): Promise<FundStats> {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const rows = await fetchAll<Row>((from, to) =>
    db.from("mutual_fund_schemes").select("scheme_type,category,plan_type,amc:amcs(name)").order("scheme_code").range(from, to));

  const sizes = new Map<string, number>();
  for (const row of rows) {
    const name = row.amc?.name ?? "Fund house not stated";
    sizes.set(name, (sizes.get(name) ?? 0) + 1);
  }
  const amcs = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)!);

  const counts = new Map<string, number>();
  for (const row of rows) {
    const plan = row.plan_type === "Direct" ? 0 : row.plan_type === "Regular" ? 1 : 2;
    const key = `${typeIndex(row)}.${plan}.${amcs.indexOf(row.amc?.name ?? "Fund house not stated")}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const groups = [...counts].map(([k, n]) => [...k.split(".").map(Number), n] as [number, number, number, number]);
  return { total: rows.length, amcs, groups };
}

const cached = unstable_cache(load, ["fund-stats"], { revalidate: 3600 });

/** Returns null when the database is not connected, so the page can say so instead of inventing numbers. */
export async function getFundStats(): Promise<FundStats | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const stats = await cached(url, key);
    return stats.total ? stats : null;
  } catch {
    return null;
  }
}
