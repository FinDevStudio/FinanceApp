import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { getFundStats, TYPE_LABELS } from "@/lib/fund-stats";
import { getGold } from "@/lib/market";

export type Series = { code: string; name: string; dates: string[]; values: number[]; change1y: number | null };

export type ConceptData = {
  gold: { price24: number; price22: number; at: string } | null;
  fundCount: number | null;
  types: { label: string; count: number }[];
  series: Series[];
};

type Scheme = { id: string; scheme_code: string; scheme_name: string; plan_type: string | null; option_type: string | null; nav_date: string | null };

/** Real price history for up to 28 gold funds, thinned to 120 points over three years. */
async function load(url: string, key: string): Promise<Series[]> {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const since = new Date();
  since.setFullYear(since.getFullYear() - 3);
  const from = since.toISOString().slice(0, 10);
  const recent = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);

  const { data } = await db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name,plan_type,option_type,nav_date")
    .not("history_filled_at", "is", null).gte("nav_date", recent).order("scheme_code").limit(300);
  const names = new Set<string>();
  const picked = ((data ?? []) as Scheme[]).filter((s) => {
    if (s.plan_type === "Regular" || s.option_type === "IDCW" || names.has(s.scheme_name)) return false;
    names.add(s.scheme_name);
    return true;
  }).slice(0, 44);

  const all = await Promise.all(picked.map(async (scheme) => {
    const { data: rows } = await db.from("scheme_nav_history").select("nav_date,nav")
      .eq("scheme_id", scheme.id).gte("nav_date", from).order("nav_date").limit(1000);
    if (!rows || rows.length < 200) return null;
    const step = (rows.length - 1) / 119;
    const thin = Array.from({ length: 120 }, (_, i) => rows[Math.round(i * step)]);
    const last = rows[rows.length - 1];
    const yearAgo = new Date(`${last.nav_date}T00:00:00Z`);
    yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
    const base = rows.findLast((r) => r.nav_date <= yearAgo.toISOString().slice(0, 10));
    return {
      code: scheme.scheme_code,
      name: scheme.scheme_name,
      dates: thin.map((r) => r.nav_date as string),
      values: thin.map((r) => Number(r.nav)),
      change1y: base ? (Number(last.nav) / Number(base.nav) - 1) * 100 : null,
    };
  }));
  return all.filter((s): s is Series => s !== null).slice(0, 28);
}

const cached = unstable_cache(load, ["concept-series"], { revalidate: 3600 });

export async function getConceptData(): Promise<ConceptData> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const [gold, stats, series] = await Promise.all([
    getGold(),
    getFundStats(),
    url && key ? cached(url, key).catch(() => []) : Promise.resolve([]),
  ]);
  return {
    gold: gold.latest ? { price24: gold.latest.price_24k, price22: gold.latest.price_22k, at: gold.latest.captured_at } : null,
    fundCount: stats?.total ?? null,
    types: stats ? TYPE_LABELS.map((label, i) => ({ label, count: stats.groups.filter((g) => g[0] === i).reduce((sum, g) => sum + g[3], 0) })) : [],
    series,
  };
}
