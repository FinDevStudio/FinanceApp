import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertForm } from "@/components/alert-form";
import { PageShell } from "@/components/page-shell";
import { PriceChart, type Point } from "@/components/price-chart";
import { WatchlistButton } from "@/components/watchlist-button";
import { day, money } from "@/lib/format";
import { fetchAll } from "@/lib/fetch-all";
import { fetchHistory } from "@/lib/jobs/sources";
import { getLearnIndex } from "@/lib/learn";
import { getPortfolios, holdsShares } from "@/lib/holdings";
import { createClient } from "@/lib/supabase/server";

async function loadFund(code: string) {
  const db = await createClient();
  if (!db) return null;
  const { data } = await db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name,nav,nav_date,category,scheme_type,plan_type,option_type,amc_id,amc:amcs(name,source_url)").eq("scheme_code", Number(code)).maybeSingle();
  return data;
}

export async function fundMetadata(code: string, routePrefix = "/funds", requireEtf = false): Promise<Metadata> {
  if (!/^\d{1,9}$/.test(code)) return { title: "Fund research", robots: { index: false, follow: false } };
  const fund = await loadFund(code);
  if (!fund) return { title: "Fund not found", robots: { index: false, follow: false } };
  const isEtf = /\betf\b|exchange[ -]?traded/i.test(`${fund.scheme_name} ${fund.scheme_type ?? ""} ${fund.category ?? ""}`);
  if (requireEtf && !isEtf) return { title: "ETF not found", robots: { index: false, follow: false } };
  const db = await createClient();
  const { data: explanation } = db ? await db.from("learn_articles").select("id").eq("status", "published").contains("related_scheme_codes", [Number(code)]).limit(1).maybeSingle() : { data: null };
  const description = `${fund.scheme_name}${fund.category ? `, ${fund.category}` : ""}. Review AMFI NAV history, verified scheme metadata and disclosed portfolio information.`;
  return {
    title: `${fund.scheme_name} research`, description,
    robots: explanation && (!requireEtf || isEtf) ? undefined : { index: false, follow: true },
    alternates: { canonical: `${routePrefix}/${code}` },
    openGraph: { type: "website", title: `${fund.scheme_name} research`, description, url: `${routePrefix}/${code}` },
    twitter: { card: "summary", title: `${fund.scheme_name} research`, description },
  };
}

export async function FundResearchPage({ code, routePrefix = "/funds", requireEtf = false }: { code: string; routePrefix?: string; requireEtf?: boolean }) {
  if (!/^\d{1,9}$/.test(code)) notFound();
  const fund = await loadFund(code);
  const db = await createClient();
  if (!fund || !db) notFound();
  const isEtf = /\betf\b|exchange[ -]?traded/i.test(`${fund.scheme_name} ${fund.scheme_type ?? ""} ${fund.category ?? ""}`);
  if (requireEtf && !isEtf) notFound();

  // Full history comes from mfapi.in; stored AMFI prices cover for it if the feed is unavailable.
  let points: Point[] = [];
  let historySource = "mfapi.in (a copy of AMFI data)";
  try {
    points = (await fetchHistory(fund.scheme_code, 21_600)).map(p => ({ date: p.date, value: p.nav }));
  } catch {
    historySource = "prices saved from AMFI";
    const saved = await fetchAll<{ nav_date: string; nav: string }>((from, to) =>
      db.from("scheme_nav_history").select("nav_date,nav").eq("scheme_id", fund.id).order("nav_date").range(from, to)).catch(() => []);
    points = saved.map(p => ({ date: p.nav_date, value: Number(p.nav) }));
  }
  const nav = fund.nav == null ? null : Number(fund.nav);
  if (nav != null && fund.nav_date && (!points.length || fund.nav_date > points[points.length - 1].date)) points.push({ date: fund.nav_date, value: nav });

  let disclosed: any[] = [];
  try {
    const result = await db.from("current_fund_holdings").select("portfolio_date,portfolio_weight,source_url,asset_type,stock:stocks(name,isin,sector_id)").eq("scheme_id", fund.id).order("portfolio_weight", { ascending: false }).limit(1000);
    if (!result.error) disclosed = result.data ?? [];
  } catch { /* Holdings remain unavailable if the latest holdings migration is not installed. */ }
  const sectorsResult = disclosed.length ? await db.from("sectors").select("id,name") : { data: [] };
  const sectorNames = new Map<string, string>((sectorsResult.data ?? []).map((row: any) => [row.id, row.name]));
  // The same snapshot the overlap tool uses, when the database has nothing usable for this scheme.
  if (!disclosed.some(row => ["Equity", "Foreign Equity"].includes(row.asset_type))) {
    const portfolio = (await getPortfolios())?.schemes.find(s => s.amfiCodes?.includes(Number(code)));
    if (portfolio && holdsShares(portfolio)) {
      disclosed = [...portfolio.holdings].sort((a, b) => b.weight - a.weight).map(h => ({
        portfolio_date: portfolio.portfolioDate, portfolio_weight: h.weight, source_url: portfolio.sourceUrl, asset_type: h.asset,
        stock: { name: h.name, isin: h.isin, sector_id: h.industry ?? null },
      }));
      for (const h of portfolio.holdings) if (h.industry) sectorNames.set(h.industry, h.industry);
    }
  }
  const equity = disclosed.filter(row => ["Equity", "Foreign Equity"].includes(row.asset_type) && Number(row.portfolio_weight) > 0 && row.stock?.isin);
  const sectorTotals = new Map<string, number>();
  for (const row of equity) {
    const sector = sectorNames.get(row.stock.sector_id) ?? "Unclassified";
    sectorTotals.set(sector, (sectorTotals.get(sector) ?? 0) + Number(row.portfolio_weight));
  }
  const sourceUrl = disclosed.find(row => typeof row.source_url === "string")?.source_url as string | undefined;
  const reportingDate = disclosed[0]?.portfolio_date as string | undefined;
  const { data: expenseRows } = await db.from("scheme_expense_ratios").select("effective_date,expense_ratio,source_url").eq("scheme_id", fund.id).order("effective_date", { ascending: false }).limit(1);
  const expense = expenseRows?.[0] ?? null;
  const amc = fund.amc as unknown as { name?: string | null; source_url?: string | null } | null;
  const { articles } = await getLearnIndex();
  const related = articles.filter(article => article.related_scheme_codes.includes(Number(code)) || (fund.category && article.tags.some(tag => tag.toLowerCase().includes(String(fund.category).toLowerCase())))).slice(0, 4);

  return <PageShell title={fund.scheme_name} intro={[amc?.name, fund.category, fund.plan_type, fund.option_type].filter(Boolean).join(" · ")}>
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
      <section className="panel p-6">
        <h2 className="text-lg font-bold">Fund details</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Fund house</dt><dd className="font-semibold">{amc?.name ?? "Not stated"}</dd></div>
          <div><dt className="text-muted">AMFI category</dt><dd className="font-semibold">{fund.category ?? "Not available in scheme data"}</dd></div>
          <div><dt className="text-muted">Plan and option</dt><dd className="font-semibold">{[fund.plan_type, fund.option_type].filter(Boolean).join(" · ") || "Not stated"}</dd></div>
          <div><dt className="text-muted">Scheme code</dt><dd className="font-semibold">{fund.scheme_code}</dd></div>
          <div><dt className="text-muted">Current NAV</dt><dd className="font-semibold">{nav == null ? "Unavailable" : `${money(nav)} on ${day(fund.nav_date)}`}</dd></div>
          <div><dt className="text-muted">Expense ratio</dt><dd className="font-semibold">{expense ? `${Number(expense.expense_ratio).toFixed(2)}% (${day(expense.effective_date)})` : "Not available in the current data"}</dd></div>
        </dl>
        <div className="mt-5 rounded-xl bg-canvas p-4 text-sm">
          <h3 className="font-bold">Understand this fund</h3>
          <p className="mt-2">This page identifies the scheme using its AMFI name, category, plan and option. The current scheme database does not contain this scheme’s official objective, strategy, benchmark, fund manager, assets under management or riskometer. Those details are not inferred here; check the latest Scheme Information Document and factsheet from the fund house.</p>
          {amc?.source_url?.startsWith("https://") && <a href={amc.source_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block font-semibold text-brand underline">Visit the fund house website</a>}
        </div>
      </section>
      <div className="space-y-4"><section className="panel p-5"><h2 className="text-lg font-bold">Personalise your research</h2><p className="mt-1 text-sm text-muted">Save this scheme to your private watchlist.</p><div className="mt-3"><WatchlistButton schemeId={fund.id} schemeCode={fund.scheme_code} /></div></section><AlertForm schemeId={fund.id} price={nav} /></div>
    </div>

    <section className="panel mt-4 p-6">
      <h2 className="text-xl font-bold">NAV history</h2>
      <p className="mt-2 text-sm text-muted">NAV: {nav == null ? "unavailable" : money(nav)} on {day(fund.nav_date)}, from AMFI. History source: {historySource}. Past performance describes earlier observations and does not indicate future returns.</p>
      <PriceChart points={points} label="NAV" />
    </section>

    <section className="panel mt-4 p-6">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-xl font-bold">Disclosed portfolio</h2><p className="mt-1 text-sm text-muted">{reportingDate ? `Reporting month: ${new Date(`${reportingDate.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}.` : "No holdings snapshot is available for this scheme."} {equity.length ? `${equity.length} positive equity positions with usable ISINs are shown in the analysis.` : "Equity exposure is unavailable; missing data is not treated as zero."}</p></div>{sourceUrl?.startsWith("https://") && <a className="text-sm font-semibold text-brand underline" href={sourceUrl} target="_blank" rel="noopener noreferrer">Disclosure source</a>}</div>
      {equity.length > 0 && <>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div><h3 className="font-semibold">Largest reported equity positions</h3><ul className="mt-2 divide-y divide-line">{equity.slice(0, 10).map((row, index) => <li key={row.stock.isin} className="flex justify-between gap-4 py-2 text-sm"><span>{index + 1}. {row.stock.name}</span><b>{Number(row.portfolio_weight).toFixed(2)}%</b></li>)}</ul></div>
          <div><h3 className="font-semibold">Sector exposure</h3><ul className="mt-2 divide-y divide-line">{[...sectorTotals].sort((a,b) => b[1]-a[1]).slice(0, 12).map(([sector, weight]) => <li key={sector} className="flex justify-between gap-4 py-2 text-sm"><span>{sector}</span><b>{weight.toFixed(2)}%</b></li>)}</ul></div>
        </div>
        <p className="mt-4 text-xs text-muted">This table includes positive equity and foreign-equity positions only. It is a disclosure snapshot, not a live holdings feed. Other assets are excluded from stock analysis.</p>
      </>}
    </section>

    {related.length > 0 && <section className="panel mt-4 p-6"><h2 className="text-xl font-bold">Learn about this fund and its category</h2><ul className="mt-3 grid gap-3 sm:grid-cols-2">{related.map(article => <li key={article.slug}><Link className="font-semibold text-brand underline" href={`/learn/${article.slug}`}>{article.title}</Link><p className="mt-1 text-sm text-muted">{article.excerpt}</p></li>)}</ul></section>}
    <p className="mt-4 text-xs text-muted">Fund facts are shown only when present in the source database. Verify current scheme documents before investing. This page is educational and is not a personalized recommendation.</p>
  </PageShell>;
}
