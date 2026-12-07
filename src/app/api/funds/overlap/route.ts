import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { compareStoredHoldings } from "@/lib/analytics/local-overlap";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("schemeCodes") ?? "";
  const values = raw.split(",").map((value) => value.trim());
  if (
    values.length < 2 ||
    values.length > 6 ||
    values.some((value) => !/^\d{1,12}$/.test(value)) ||
    new Set(values).size !== values.length
  ) {
    return NextResponse.json({ error: "Provide 2â€“6 unique schemeCodes as comma-separated integers." }, { status: 400 });
  }

  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Fund analytics are not configured." }, { status: 503 });
  const result = await compareStoredHoldings(supabase, values.map(Number));
  return NextResponse.json(result.body, { status: result.status });
}


