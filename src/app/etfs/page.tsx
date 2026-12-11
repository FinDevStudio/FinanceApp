import type { Metadata } from "next";
import { fetchAll } from "@/lib/fetch-all";
import { PageShell } from "@/components/page-shell";
import { EtfExplorer, type EtfRow } from "./explorer";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "ETF Explorer: Exchange-Traded Funds | Fundscope",
  description: "Explore AMFI-listed ETF schemes and review available NAV and portfolio information.",
  alternates: { canonical: "/etfs" },
};

export default async function Etfs() {
  const db = await createClient();
  let funds: EtfRow[] = [];
  if (db) {
    funds = await fetchAll<EtfRow>((from, to) => db.from("mutual_fund_schemes").select("scheme_code,scheme_name,category,scheme_type,plan_type,option_type,nav,nav_date")
      .or("scheme_name.ilike.%ETF%,scheme_type.ilike.%ETF%,scheme_type.ilike.%Exchange Traded%")
      .order("scheme_name").order("scheme_code").range(from, to)).catch(() => []);
    // "ETF" can sit inside another word, and funds that only invest in ETFs are not ETFs.
    funds = funds.filter((fund) => /\betf\b|exchange[ -]?traded/i.test(`${fund.scheme_name} ${fund.scheme_type ?? ""}`) && !/fund of funds?|\bfof\b|etf fund\b/i.test(fund.scheme_name));
  }
  return <PageShell title="ETF explorer" intro="Find ETF schemes in the AMFI scheme list. Open a scheme to see the verified data available for it.">
    <p className="mb-4 text-sm text-muted">This list is based on AMFI scheme names and classifications and may not include every exchange-traded product. Trading volume, bid–ask spread, assets under management and tracking metrics are not currently supplied by this dataset.</p>
    <EtfExplorer initialFunds={funds} />
  </PageShell>;
}
