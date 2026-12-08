import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import { getPortfolios } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const codes = [...new Set(new URL(request.url).searchParams.getAll("code").flatMap(x => x.split(",")).filter(x => /^\d+$/.test(x)))].slice(0, 8);
  if (!codes.length) return NextResponse.json({ error: "Select at least one scheme." }, { status: 400 });
  const data = await getPortfolios();
  const funds = codes.map(code => {
    const p = data?.schemes.find(s => s.amfiCodes?.includes(Number(code)));
    return p ? { id: code, portfolioId: p.id, name: p.name, holdings: p.holdings } : null;
  });
  if (funds.some(f => !f)) return NextResponse.json({ error: "Holdings are not available for one or more selected schemes." }, { status: 404 });
  const supabase = await createClient();
  let navs: { id: string; name: string; date: string; nav: number }[] = [];
  let navStatus: "available" | "no-data" | "not-configured" = "not-configured";
  if (supabase) {
    const { data: schemeRows, error } = await supabase.from("mutual_fund_schemes").select("id,scheme_code,scheme_name").in("scheme_code", codes.map(Number));
    if (!error && schemeRows?.length) {
      const series = await Promise.all(schemeRows.map(async scheme => {
        try {
          const points = await fetchAll<{ nav_date: string; nav: number }>((start, end) => supabase.from("scheme_nav_history").select("nav_date,nav").eq("scheme_id", scheme.id).order("nav_date").range(start, end));
          return points.map(p => ({ id: String(scheme.scheme_code), name: scheme.scheme_name, date: p.nav_date, nav: Number(p.nav) }));
        } catch { return []; }
      }));
      navs = series.flat(); navStatus = navs.length ? "available" : "no-data";
    } else navStatus = "no-data";
  }
  return NextResponse.json({ month: data?.month ?? "", funds, navs, navStatus });
}
