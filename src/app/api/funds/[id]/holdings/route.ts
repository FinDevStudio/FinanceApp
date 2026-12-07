import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const code = (await context.params).id;
  if (!/^\d{1,12}$/.test(code)) return NextResponse.json({ error: "Invalid scheme code." }, { status: 400 });
  const db = await createClient(); if (!db) return NextResponse.json({ error: "Fund service is not configured." }, { status: 503 });
  const { data: scheme } = await db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name").eq("scheme_code", Number(code)).maybeSingle();
  if (!scheme) return NextResponse.json({ error: "Scheme not found." }, { status: 404 });
  const { data, error } = await db.from("current_fund_holdings").select("portfolio_date,quantity,market_value,portfolio_weight,asset_class,source_url,stock:stocks(name,isin,sector:sectors(name))").eq("scheme_id", scheme.id).order("portfolio_date", { ascending: false }).limit(10000);
  if (error) return NextResponse.json({ error: "Could not load holdings." }, { status: 503 });
  return NextResponse.json({ scheme: scheme.scheme_name, data: data ?? [], source: "AMFI scheme-wise portfolio disclosure", portfolioDate: data?.[0]?.portfolio_date ?? null });
}
