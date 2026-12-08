export type Holding = { name: string; isin: string; asset: string; weight: number; industry?: string };
export type Shared = { isin: string; name: string; a: number; b: number; shared: number; sector?: string };
export type FundPortfolio = { id: string; name: string; holdings: Holding[] };

export type WeightedFundPortfolio = FundPortfolio & { marketValue: number | null };

/** Market-value weighted exposure for a real portfolio. Funds without both a
 * positive market value and comparable holdings are excluded and returned as
 * unavailable; callers must surface this coverage gap instead of treating it
 * as zero exposure. Percentages are relative to the value of included equity. */
export function analyzeWeightedPortfolio(funds: WeightedFundPortfolio[]) {
  const eligible = funds.filter(f => f.marketValue !== null && Number.isFinite(f.marketValue) && f.marketValue > 0 && f.holdings.length > 0);
  const unavailable = funds.filter(f => !eligible.includes(f)).map(f => f.id);
  if (!eligible.length) return { available: false as const, totalEquityValue: null, coveredFundValue: 0, unavailable, stocks: [], sectors: [], pairwise: [], equityCoveragePct: null };
  const coveredFundValue = eligible.reduce((sum, f) => sum + (f.marketValue as number), 0);
  const equityMarketValue = eligible.reduce((sum, f) => sum + (f.marketValue as number) * [...shares(f.holdings).values()].reduce((n,h) => n+h.weight,0) / 100, 0);
  const stockMap = new Map<string, { name: string; sector?: string; exposureValue: number; funds: Map<string, number> }>();
  for (const fund of eligible) {
    const fundValue = fund.marketValue as number;
    for (const holding of shares(fund.holdings).entries()) {
      const [isin, position] = holding;
      const exposureValue = fundValue * position.weight / 100;
      const existing = stockMap.get(isin) ?? { name: position.name, sector: position.sector, exposureValue: 0, funds: new Map<string, number>() };
      existing.exposureValue += exposureValue;
      existing.funds.set(fund.id, exposureValue);
      stockMap.set(isin, existing);
    }
  }
  const stocks = [...stockMap].map(([isin, stock]) => ({ isin, name: stock.name, sector: stock.sector ?? null, exposureValue: stock.exposureValue, exposurePct: equityMarketValue > 0 ? stock.exposureValue / equityMarketValue * 100 : null, funds: [...stock.funds].map(([fundId, value]) => ({ fundId, exposureValue: value })) })).sort((a,b) => b.exposureValue-a.exposureValue);
  const sectorMap = new Map<string, { exposureValue: number; funds: Set<string> }>();
  for (const stock of stocks) {
    const value = sectorMap.get(stock.sector ?? "Unclassified") ?? { exposureValue: 0, funds: new Set<string>() };
    value.exposureValue += stock.exposureValue;
    stock.funds.forEach(f => value.funds.add(f.fundId));
    sectorMap.set(stock.sector ?? "Unclassified", value);
  }
  const pairwise = eligible.flatMap((fund, index) => eligible.slice(index + 1).map(other => ({ a: fund.id, b: other.id, ...overlap(fund.holdings, other.holdings) })));
  return { available: true as const, totalEquityValue: equityMarketValue, coveredFundValue, unavailable,
    equityCoveragePct: coveredFundValue / funds.reduce((sum,f) => sum + (f.marketValue !== null && Number.isFinite(f.marketValue) && f.marketValue > 0 ? f.marketValue : 0), 0) * 100,
    stocks, sectors: [...sectorMap].map(([sector,value]) => ({ sector, exposureValue: value.exposureValue, exposurePct: equityMarketValue > 0 ? value.exposureValue / equityMarketValue * 100 : null, fundCount: value.funds.size })).sort((a,b)=>b.exposureValue-a.exposureValue), pairwise };
}

function shares(holdings: Holding[]) {
  const out = new Map<string, { name: string; weight: number; sector?: string }>();
  for (const h of holdings) {
    if ((h.asset !== "Equity" && h.asset !== "Foreign Equity") || !h.isin?.trim() || !(Number(h.weight) > 0)) continue;
    const isin = h.isin.trim().toUpperCase(), seen = out.get(isin);
    out.set(isin, { name: seen?.name ?? h.name, weight: (seen?.weight ?? 0) + Number(h.weight), sector: seen?.sector ?? h.industry });
  }
  return out;
}

export function overlap(first: Holding[], second: Holding[]) {
  const a = shares(first), b = shares(second), common: Shared[] = [];
  for (const [isin, one] of a) {
    const two = b.get(isin);
    if (two) common.push({ isin, name: one.name, a: one.weight, b: two.weight, shared: Math.min(one.weight, two.weight), sector: one.sector ?? two.sector });
  }
  common.sort((x, y) => y.shared - x.shared);
  return { percent: common.reduce((sum, c) => sum + c.shared, 0), common, countA: a.size, countB: b.size,
    uniqueA: [...a].filter(([isin]) => !b.has(isin)).map(([isin, v]) => ({ isin, ...v })),
    uniqueB: [...b].filter(([isin]) => !a.has(isin)).map(([isin, v]) => ({ isin, ...v })) };
}

/** Equal fund allocations; duplicated share exposure is the sum of each stock's
 * equal-weighted portfolio exposure beyond its largest single-fund contribution.
 * The score is 100 minus this duplicated share exposure, scaled by equity exposure. */
export function analyzePortfolio(funds: FundPortfolio[]) {
  const maps = funds.map(f => shares(f.holdings));
  const pairwise = funds.flatMap((f, i) => funds.slice(i + 1).map((g, j) => ({ a: f.id, b: g.id, ...overlap(f.holdings, g.holdings), samePortfolio: identical(maps[i], maps[i + j + 1]) })));
  const names = new Map<string, { name: string; sector?: string }>();
  maps.forEach(m => m.forEach((v, k) => names.set(k, { name: v.name, sector: v.sector })));
  const stocks = [...names].map(([isin, meta]) => {
    const weights = maps.map(m => m.get(isin)?.weight ?? 0), exposure = weights.reduce((a, b) => a + b, 0) / Math.max(1, funds.length);
    return { isin, ...meta, weights, exposure, fundsHolding: weights.filter(Boolean).length, duplicate: Math.max(0, exposure - Math.max(...weights) / Math.max(1, funds.length)) };
  }).sort((a, b) => b.exposure - a.exposure);
  const equity = maps.reduce((n, m) => n + [...m.values()].reduce((s, h) => s + h.weight, 0), 0) / Math.max(1, funds.length);
  const duplicated = stocks.reduce((n, s) => n + s.duplicate, 0);
  const sectors = new Map<string, { exposure: number; funds: Set<string>; common: number }>();
  stocks.forEach(s => { const key = s.sector || "Unclassified"; const v = sectors.get(key) ?? { exposure: 0, funds: new Set<string>(), common: 0 }; v.exposure += s.exposure; v.common += s.duplicate; s.weights.forEach((w, i) => { if (w > 0) v.funds.add(funds[i].id); }); sectors.set(key, v); });
  return { stocks, pairwise, sectors: [...sectors].map(([sector, v]) => ({ sector, exposure: v.exposure, duplicated: v.common, funds: v.funds.size })).sort((a,b) => b.exposure-a.exposure),
    equityExposure: equity, duplicatedExposure: duplicated, diversificationScore: equity ? Math.max(0, Math.min(100, 100 * (1 - duplicated / equity))) : null,
    identicalPairs: pairwise.filter(p => p.samePortfolio).map(p => [p.a, p.b]), concentration: stocks.slice(0, 5).reduce((s, x) => s + x.exposure, 0) };
}

function identical(a: Map<string, { weight: number }>, b: Map<string, { weight: number }>) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (Math.abs(v.weight - (b.get(k)?.weight ?? -999)) > 0.02) return false;
  return true;
}
