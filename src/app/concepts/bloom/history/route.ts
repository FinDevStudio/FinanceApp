import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTreeHistory } from "../data";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code") ?? "";
  if (!/^\d{1,9}$/.test(code)) return NextResponse.json({ error: "Pick a fund from the list." }, { status: 400 });
  // Only schemes we list are looked up, so this cannot be used to hammer the history source.
  const db = await createClient();
  const { data: known } = db ? await db.from("mutual_fund_schemes").select("scheme_code").eq("scheme_code", Number(code)).maybeSingle() : { data: null };
  if (!known) return NextResponse.json({ error: "That fund is not in our list." }, { status: 404 });
  try {
    const history = await getTreeHistory(Number(code));
    if (!history) return NextResponse.json({ error: "This fund has less than three months of prices, too few for a tree." }, { status: 404 });
    return NextResponse.json(history);
  } catch {
    return NextResponse.json({ error: "That fund's history did not load. Try again." }, { status: 502 });
  }
}
