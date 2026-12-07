export type Holding = { scheme_id: string; stock_id: string; quantity: number | null; market_value: number | null; portfolio_weight: number | null; portfolio_date: string; asset_class?: string | null; stock: { id: string; name: string; isin: string | null; sector: { name: string } | null } | null };

export function calculateOverlap(schemes: { id: string; scheme_code: number; scheme_name: string }[], rows: Holding[]) {
  // ISIN is the authoritative identity. Name-only rows remain visible in the
  // stored disclosure but must not be treated as the same security in overlap.
  const relevant = rows.filter((row) => row.stock?.isin && (!row.asset_class || /equity|stock|share/i.test(row.asset_class)));
  const weights = new Map<string, Map<string, number>>();
  for (const row of relevant) {
    if (row.portfolio_weight == null || !Number.isFinite(row.portfolio_weight) || row.portfolio_weight < 0) continue;
    const map = weights.get(row.scheme_id) ?? new Map<string, number>();
    map.set(row.stock_id, (map.get(row.stock_id) ?? 0) + row.portfolio_weight);
    weights.set(row.scheme_id, map);
  }
  const pairs = [];
  for (let i = 0; i < schemes.length; i++) for (let j = i + 1; j < schemes.length; j++) {
    const left = weights.get(schemes[i].id) ?? new Map(); const right = weights.get(schemes[j].id) ?? new Map();
    const shared = [...left.keys()].filter((id) => right.has(id));
    const overlap = shared.reduce((sum, id) => sum + Math.min(left.get(id)!, right.get(id)!), 0);
    pairs.push({ schemeA: schemes[i].scheme_code, schemeB: schemes[j].scheme_code, overlapPercentage: round(overlap), commonStocks: shared.length });
  }
  const stockById = new Map(relevant.filter(r => r.stock).map(r => [r.stock_id, r.stock!]));
  const holdings = [...new Set(relevant.map(r => r.stock_id))].map(stockId => {
    const exposures = schemes.map(scheme => ({ schemeCode: scheme.scheme_code, schemeName: scheme.scheme_name, weight: weights.get(scheme.id)?.get(stockId) ?? 0 }));
    return { stock: stockById.get(stockId)!, exposures, combinedWeight: exposures.reduce((sum, x) => sum + x.weight, 0), inFundCount: exposures.filter(x => x.weight > 0).length };
  }).filter(row => row.inFundCount > 1).sort((a,b) => b.combinedWeight-a.combinedWeight);
  const sectors = new Map<string, number>();
  for (const row of relevant) { const weight = row.portfolio_weight; const sector = row.stock?.sector?.name; if (weight != null && sector) sectors.set(sector, (sectors.get(sector) ?? 0) + weight / schemes.length); }
  const reportingDates = schemes.map((scheme) => ({ schemeCode: scheme.scheme_code, schemeName: scheme.scheme_name, reportingDate: rows.find((row) => row.scheme_id === scheme.id)?.portfolio_date ?? null }));
  return { reportingDates, methodology: "Pairwise overlap = sum across stocks of min(fund A weight, fund B weight), using each scheme's latest available reported portfolio. Reporting dates may differ by scheme. Combined holding weight is the sum of selected fund weights and is not normalized by invested amount.", pairs, commonHoldings: holdings, sectors: [...sectors.entries()].map(([sector, averageWeight]) => ({ sector, averageWeight: round(averageWeight) })).sort((a,b) => b.averageWeight-a.averageWeight) };
}
function round(value: number) { return Math.round(value * 10000) / 10000; }
