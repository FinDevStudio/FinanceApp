import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const code = (await context.params).id;
  if (!/^\d{1,12}$/.test(code)) return NextResponse.json({ error: "Invalid scheme code." }, { status: 400 });
  const from = request.nextUrl.searchParams.get("from"); const to = request.nextUrl.searchParams.get("to");
  for (const date of [from, to]) if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) return NextResponse.json({ error: "Dates must use YYYY-MM-DD." }, { status: 400 });
  const db = await createClient(); if (!db) return NextResponse.json({ error: "Fund service is not configured." }, { status: 503 });
  const { data: scheme, error: schemeError } = await db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name").eq("scheme_code", Number(code)).maybeSingle();
  if (schemeError) return NextResponse.json({ error: "Could not load scheme." }, { status: 503 });
  if (!scheme) return NextResponse.json({ error: "Scheme not found." }, { status: 404 });
  let query = db.from("scheme_nav_history").select("nav_date,nav,source_url").eq("scheme_id", scheme.id).order("nav_date", { ascending: true }).limit(10000);
  if (from) query = query.gte("nav_date", from); if (to) query = query.lte("nav_date", to);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Could not load NAV history." }, { status: 503 });
  return NextResponse.json({ scheme: { schemeCode: scheme.scheme_code, schemeName: scheme.scheme_name }, data, source: "AMFI", records: data?.length ?? 0, note: "History begins when this system started ingesting; no earlier NAV is fabricated." });
}
