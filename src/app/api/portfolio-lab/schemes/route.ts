import { NextResponse } from "next/server";
import { getPortfolios, getSchemeVariants } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  const offset = Math.max(0, Number(new URL(request.url).searchParams.get("offset") ?? 0) || 0);
  if (q.length < 2) return NextResponse.json({ data: [] });
  const portfolios = await getPortfolios();
  const variants = await getSchemeVariants(portfolios?.schemes ?? []);
  const matches = variants.filter(v => `${v.parentName} ${v.name} ${v.houseName} ${v.category} ${v.plan} ${v.option} ${v.code}`.toLowerCase().includes(q));
  const data = matches.slice(offset, offset + 20)
    .map(v => ({ code: v.code, id: v.id, label: `${v.parentName} · ${v.plan} · ${v.option}`, parent: v.parentName, available: v.available }));
  return NextResponse.json({ data, nextOffset: offset + data.length < matches.length ? offset + data.length : null, month: portfolios?.month ?? null });
}
