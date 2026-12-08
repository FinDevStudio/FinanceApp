export type Holding = { name: string; isin: string; asset: string; weight: number };
export type Shared = { isin: string; name: string; a: number; b: number; shared: number };

/** Shares held by a fund, one entry per company, with its percentage of the fund. */
function shares(holdings: Holding[]) {
  const out = new Map<string, { name: string; weight: number }>();
  for (const h of holdings) {
    if ((h.asset !== "Equity" && h.asset !== "Foreign Equity") || !h.isin || !(h.weight > 0)) continue;
    const seen = out.get(h.isin);
    out.set(h.isin, { name: seen?.name ?? h.name, weight: (seen?.weight ?? 0) + h.weight });
  }
  return out;
}

/**
 * How much of two funds is the same shares: for every company both hold, the smaller of the two
 * percentages, added up. Debt, cash and derivatives are not counted.
 */
export function overlap(first: Holding[], second: Holding[]) {
  const a = shares(first), b = shares(second);
  const common: Shared[] = [];
  for (const [isin, one] of a) {
    const two = b.get(isin);
    if (two) common.push({ isin, name: one.name, a: one.weight, b: two.weight, shared: Math.min(one.weight, two.weight) });
  }
  common.sort((x, y) => y.shared - x.shared);
  return { percent: common.reduce((sum, c) => sum + c.shared, 0), common, countA: a.size, countB: b.size };
}
