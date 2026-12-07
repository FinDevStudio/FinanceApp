import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { compareStoredHoldings } from "@/lib/analytics/local-overlap";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const codes = (body as { schemeCodes?: unknown })?.schemeCodes;
  if (
    !Array.isArray(codes) ||
    codes.length < 2 ||
    codes.length > 6 ||
    codes.some((code) => !Number.isSafeInteger(code) || (code as number) <= 0) ||
    new Set(codes).size !== codes.length
  ) {
    return NextResponse.json({ error: "Choose 2â€“6 unique valid scheme codes." }, { status: 400 });
  }

  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Fund analytics are not configured." }, { status: 503 });
  const result = await compareStoredHoldings(supabase, codes as number[]);
  return NextResponse.json(result.body, { status: result.status });
}


