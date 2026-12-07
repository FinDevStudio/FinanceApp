import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateOverlap, type Holding } from "@/lib/analytics/overlap";

type Scheme = { id: string; scheme_code: number; scheme_name: string };

/** Compare only the latest AMFI disclosure already stored in Supabase. */
export async function compareStoredHoldings(supabase: SupabaseClient, codes: number[]) {
  const { data: schemes, error: schemeError } = await supabase
    .from("mutual_fund_schemes")
    .select("id,scheme_code,scheme_name")
    .in("scheme_code", codes);
  if (schemeError) {
    return { status: 503, body: { error: "Could not look up the selected schemes.", code: "scheme_lookup_failed" } };
  }
  if (!schemes || schemes.length !== codes.length) {
    return { status: 404, body: { error: "One or more selected AMFI scheme codes were not found in the scheme master.", code: "scheme_not_found" } };
  }

  const typedSchemes = schemes as Scheme[];
  const ids = typedSchemes.map((scheme) => scheme.id);
  const rawRows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("current_fund_holdings")
      .select("scheme_id,stock_id,portfolio_date,quantity,market_value,portfolio_weight,asset_class,stock:stocks(id,name,isin,sector:sectors(name))")
      .in("scheme_id", ids)
      .range(offset, offset + 999);
    if (error) {
      return { status: 503, body: { error: "Could not load stored AMFI portfolio disclosures.", code: "holdings_lookup_failed" } };
    }
    rawRows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const rows = rawRows.map((row): Holding => ({
    scheme_id: row.scheme_id,
    stock_id: row.stock_id,
    quantity: row.quantity == null ? null : Number(row.quantity),
    market_value: row.market_value == null ? null : Number(row.market_value),
    portfolio_weight: row.portfolio_weight == null ? null : Number(row.portfolio_weight),
    portfolio_date: row.portfolio_date,
    asset_class: row.asset_class,
    stock: row.stock ? {
      id: row.stock.id,
      name: row.stock.name,
      isin: row.stock.isin,
      sector: Array.isArray(row.stock.sector) ? row.stock.sector[0] ?? null : row.stock.sector,
    } : null,
  }));
  const result = calculateOverlap(typedSchemes, rows);
  const today = new Date();
  const reportingDates = result.reportingDates.map((item) => {
    if (!item.reportingDate) return { ...item, stale: false, unavailable: true };
    const date = new Date(`${item.reportingDate}T00:00:00Z`);
    const ageDays = Math.floor((Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - date.getTime()) / 86_400_000);
    return { ...item, stale: ageDays > 183, unavailable: false };
  });

  return {
    status: 200,
    body: {
      source: "AMFI scheme-wise portfolio disclosure",
      fetchedOnDemand: false,
      persisted: true,
      ...result,
      reportingDates,
      unavailableSchemes: reportingDates.filter((item) => item.unavailable).map((item) => item.schemeName),
      staleSchemes: reportingDates.filter((item) => item.stale).map((item) => item.schemeName),
    },
  };
}

