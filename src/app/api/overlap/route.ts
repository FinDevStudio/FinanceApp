import { NextResponse } from "next/server";
import { analyzePortfolio, overlap } from "@/lib/core/overlap";
import { getPortfolios, holdsShares } from "@/lib/holdings";
import { getChoices, searchChoices } from "@/lib/overlap-choices";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const search = params.get("search");
  if (search !== null) return NextResponse.json({ choices: searchChoices((await getChoices()).choices, search.slice(0, 100)) });
  const data = await getPortfolios();
  const ids = [...new Set((params.get("ids") ?? "").split(",").filter(Boolean))].slice(0, 8);
  if (ids.length >= 2) {
    const selections = ids.map(id => { const split = id.lastIndexOf("::"); return { id, portfolioId: split < 0 ? "" : id.slice(0, split), code: split < 0 ? "" : id.slice(split + 2) }; });
    const schemes = selections.map(v => { const base = data?.schemes.find(s => s.id === v.portfolioId); return base ? { ...base, id: v.id, name: `${base.name} · AMFI ${v.code}` } : undefined; });
    if (schemes.some(s => !s)) return NextResponse.json({ error: "One or more funds are unavailable in this holdings file." }, { status: 404 });
    const selected = schemes as NonNullable<typeof schemes[number]>[];
    const current = analyzePortfolio(selected);
    const selectedPortfolioIds = new Set(selections.map(s => s.portfolioId));
    const { choices } = await getChoices();
    // Only suggest a portfolio that a reader can actually switch to.
    const pickable = new Set(choices.filter(c => c.available).map(c => c.portfolioId));
    const candidates = (data?.schemes ?? []).filter(s => holdsShares(s) && !selectedPortfolioIds.has(s.id) && pickable.has(s.id)).slice(0, 1200);
    const recommendations = candidates.map(candidate => {
      const best = Math.max(...selected.map(s => Math.min(100, overlap(s.holdings, candidate.holdings).percent)));
      const beforeEq = selected.reduce((n, s) => n + s.holdings.filter(h => (h.asset === "Equity" || h.asset === "Foreign Equity") && h.isin && h.weight > 0).reduce((x, h) => x + h.weight, 0), 0) / selected.length;
      const candidateEq = candidate.holdings.filter(h => (h.asset === "Equity" || h.asset === "Foreign Equity") && h.isin && h.weight > 0).reduce((x, h) => x + h.weight, 0);
      if (Math.abs(beforeEq - candidateEq) > 20) return null;
      const replaced = selected.map((s, i) => analyzePortfolio(selected.map((x, j) => i === j ? candidate : x)));
      const bestAfter = Math.min(...replaced.map(x => x.duplicatedExposure));
      const improvement = current.duplicatedExposure - bestAfter;
      if (improvement <= 0.1) return null;
      const analysis = replaced[replaced.findIndex(x => x.duplicatedExposure === bestAfter)];
      return { id: candidate.id, name: candidate.name, overlapWithClosestFund: best, duplicatedExposureAfter: bestAfter,
        reducedExposure: improvement, newStocks: analysis.stocks.filter(x => x.fundsHolding === 1 && !selected.some(f => f.holdings.some(h => h.isin === x.isin))).length };
    }).filter(Boolean).sort((a, b) => (b?.reducedExposure ?? 0) - (a?.reducedExposure ?? 0)).slice(0, 5);
    const ideas = recommendations.map((idea) => {
      const same = choices.filter((c) => c.portfolioId === idea!.id && c.available);
      return { ...idea!, choice: same.find((c) => c.plan === "Direct" && /growth/i.test(c.option)) ?? same[0] ?? null };
    });
    return NextResponse.json({ month: data!.month, source: data!.source, result: current, recommendations: ideas, funds: selected.map(s => ({ id: s.id, name: s.name, houseName: s.houseName, holdingsCount: s.holdings.length, reportingDate: s.portfolioDate ?? null, sourceUrl: s.sourceUrl ?? null })) });
  }
  const a = data?.schemes.find((s) => s.id === params.get("a"));
  const b = data?.schemes.find((s) => s.id === params.get("b"));
  if (!a || !b) return NextResponse.json({ error: "Choose two funds from the list." }, { status: 404 });
  return NextResponse.json({ month: data?.month, result: overlap(a.holdings, b.holdings) });
}
