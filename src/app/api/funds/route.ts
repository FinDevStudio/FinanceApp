import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const category = request.nextUrl.searchParams.get("category")?.trim() ?? "";
  const plan = request.nextUrl.searchParams.get("plan")?.trim() ?? "";
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") ?? 100);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 100;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Fund service is not configured." }, { status: 503 });
  if (request.nextUrl.searchParams.get("facets") === "1") {
    let data: { category: string | null; plan_type: string | null }[];
    try {
      data = await fetchAll((from, to) => supabase.from("mutual_fund_schemes").select("category,plan_type").order("scheme_code").range(from, to));
    } catch {
      return NextResponse.json({ error: "Fund filter options are unavailable." }, { status: 503 });
    }
    return NextResponse.json({ categories: [...new Set(data.map(row => row.category).filter(Boolean))].sort(), plans: [...new Set(data.map(row => row.plan_type).filter(Boolean))].sort() });
  }

  const columns = "scheme_code,scheme_name,nav,nav_date,category,scheme_type,plan_type,option_type,isin_growth,isin_dividend_payout,isin_dividend_reinvestment,amc_id,amc:amcs(name)";
  const clean = q.replace(/[^a-z0-9\s&-]/gi, "");
  const pattern = `%${clean}%`;
  let query = supabase.from("mutual_fund_schemes").select(columns).order("scheme_name").limit(limit);
  if (q) query = query.or(`scheme_name.ilike.${pattern},category.ilike.${pattern},scheme_type.ilike.${pattern},plan_type.ilike.${pattern},option_type.ilike.${pattern},isin_growth.ilike.${pattern},isin_dividend_payout.ilike.${pattern},isin_dividend_reinvestment.ilike.${pattern}`);
  if (category) query = query.eq("category", category);
  if (plan === "Direct" || plan === "Regular") query = query.eq("plan_type", plan);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Fund data is unavailable." }, { status: 503 });

  let rows = data ?? [];
  if (q) {
    const { data: amcs } = await supabase.from("amcs").select("id").ilike("name", pattern).limit(100);
    const amcIds = (amcs ?? []).map(row => row.id);
    if (amcIds.length) {
      let byAmc = supabase.from("mutual_fund_schemes").select(columns).in("amc_id", amcIds).order("scheme_name").limit(limit);
      if (category) byAmc = byAmc.eq("category", category);
      if (plan === "Direct" || plan === "Regular") byAmc = byAmc.eq("plan_type", plan);
      const result = await byAmc;
      if (!result.error) {
        const merged = new Map(rows.map((row: any) => [row.scheme_code, row]));
        for (const row of result.data ?? []) merged.set(row.scheme_code, row);
        rows = [...merged.values()].sort((a: any, b: any) => a.scheme_name.localeCompare(b.scheme_name)).slice(0, limit);
      }
    }
  }
  const updatedAt = rows.map((x) => x.nav_date).filter(Boolean).sort().at(-1) ?? null;
  return NextResponse.json({ data: rows.map((x: any) => ({ ...x, isin: x.isin_growth ?? x.isin_dividend_payout ?? x.isin_dividend_reinvestment ?? null, amc_name: x.amc?.name ?? null })), source: "AMFI", updatedAt });
}
