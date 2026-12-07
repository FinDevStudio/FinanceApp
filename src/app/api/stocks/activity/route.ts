import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const EVENTS = new Set(["new_buy", "exit", "increase", "reduction", "significant_change", "weight_change"]);
export async function GET(request: NextRequest) {
  const type = request.nextUrl.searchParams.get("type"); const month = request.nextUrl.searchParams.get("month");
  if (type && !EVENTS.has(type)) return NextResponse.json({ error: "Unsupported event type." }, { status: 400 });
  if (month && !/^\d{4}-\d{2}-01$/.test(month)) return NextResponse.json({ error: "Month must be the first day in YYYY-MM-01 format." }, { status: 400 });
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") ?? 20); const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 20;
  const db = await createClient(); if (!db) return NextResponse.json({ error: "Activity data is not configured." }, { status: 503 });
  let query = db.from("fund_activity_events").select("event_type,previous_quantity,current_quantity,previous_weight,current_weight,change_percentage,quantity_change_percentage,weight_change_percentage,change_basis,corporate_action_adjusted,disclosure_month,scheme:mutual_fund_schemes(scheme_code,scheme_name,amc:amcs(name)),stock:stocks(name,isin)").order("disclosure_month", { ascending: false }).limit(limit);
  if (type) query = query.eq("event_type", type); if (month) query = query.eq("disclosure_month", month);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Could not load activity events." }, { status: 503 });
  return NextResponse.json({ data: data ?? [], source: "AMC monthly portfolio disclosures", count: data?.length ?? 0, disclosureMonth: data?.[0]?.disclosure_month ?? null, quantityAndWeightAreSeparate: true });
}
