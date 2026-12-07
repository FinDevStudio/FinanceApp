import { createClient } from "@/lib/supabase/server";

export type Fund = { scheme_code: number; scheme_name: string; nav: string | null; nav_date: string | null; amc_name?: string | null; category?: string | null; scheme_type?: string | null; plan_type?: "Direct" | "Regular" | null; option_type?: "Growth" | "IDCW" | null; isin?: string | null };
export async function getFunds(): Promise<{ funds: Fund[]; updatedAt: string | null; totalCount: number; error: string | null }> {
  const supabase = await createClient();
  if (!supabase) return { funds: [], updatedAt: null, totalCount: 0, error: "Connect Supabase and run the database migration to load live AMFI data." };
  const [listing, newest] = await Promise.all([
    supabase.from("mutual_fund_schemes").select("scheme_code,scheme_name,nav,nav_date,category,scheme_type,plan_type,option_type,isin_growth,isin_dividend_payout,isin_dividend_reinvestment,amc:amcs(name)", { count: "exact" }).order("scheme_name").limit(1000),
    supabase.from("mutual_fund_schemes").select("nav_date").not("nav_date", "is", null).order("nav_date", { ascending: false }).limit(1),
  ]);
  if (listing.error || newest.error) return { funds: [], updatedAt: null, totalCount: 0, error: "Fund data is not available yet. Run the AMFI ingestion job after database setup." };
  return { funds: (listing.data ?? []).map((x: any) => ({ ...x, isin: x.isin_growth ?? x.isin_dividend_payout ?? x.isin_dividend_reinvestment ?? null, amc_name: x.amc?.name ?? null })) as Fund[], updatedAt: newest.data?.[0]?.nav_date ?? null, totalCount: listing.count ?? 0, error: null };
}
