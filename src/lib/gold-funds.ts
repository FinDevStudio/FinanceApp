import type { GoldFund } from "@/app/gold-funds/list";
import { isGoldScheme } from "@/lib/core/amfi";
import { createClient } from "@/lib/supabase/server";

/** Gold ETFs and funds that still publish a price. */
export async function getGoldFunds(): Promise<GoldFund[]> {
  const db = await createClient();
  if (!db) return [];
  const { data } = await db.from("mutual_fund_schemes").select("scheme_code,scheme_name,nav,nav_date,plan_type,option_type").ilike("scheme_name", "%gold%").order("scheme_name").limit(1000);
  const newest = (data ?? []).reduce((max, f) => (f.nav_date && f.nav_date > max ? f.nav_date : max), "");
  const cutoff = newest ? new Date(Date.parse(newest) - 30 * 86_400_000).toISOString().slice(0, 10) : "";
  return (data ?? []).filter((f) => isGoldScheme(f.scheme_name) && f.nav_date && f.nav_date >= cutoff);
}
