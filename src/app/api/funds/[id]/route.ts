import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!/^\d{1,12}$/.test(id)) return NextResponse.json({ error: "Invalid scheme code." }, { status: 400 });
  const db = await createClient(); if (!db) return NextResponse.json({ error: "Fund service is not configured." }, { status: 503 });
  const { data, error } = await db.from("mutual_fund_schemes").select("scheme_code,scheme_name,category,scheme_type,benchmark,launch_date,plan_type,option_type,isin_growth,isin_dividend_payout,isin_dividend_reinvestment,nav,nav_date,source_url,amc:amcs(name)").eq("scheme_code", Number(id)).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load scheme." }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Scheme not found." }, { status: 404 });
  return NextResponse.json({ data: { ...data, isin: data.isin_growth ?? data.isin_dividend_payout ?? data.isin_dividend_reinvestment ?? null, amc_name: (data.amc as unknown as { name: string } | null)?.name ?? null }, source: "AMFI", updatedAt: data.nav_date });
}
