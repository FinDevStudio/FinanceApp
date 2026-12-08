import { NextResponse } from "next/server";
import { overlap } from "@/lib/core/overlap";
import { getPortfolios } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const data = await getPortfolios();
  const a = data?.schemes.find((s) => s.id === params.get("a"));
  const b = data?.schemes.find((s) => s.id === params.get("b"));
  if (!a || !b) return NextResponse.json({ error: "Choose two funds from the list." }, { status: 404 });
  return NextResponse.json(overlap(a.holdings, b.holdings));
}
