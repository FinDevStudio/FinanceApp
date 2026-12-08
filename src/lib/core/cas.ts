/** Deterministic CAS normalization and portfolio calculations. No document or
 * investor identifiers belong in this module; callers pass extracted values. */
export type CasTransactionType = "purchase" | "redemption" | "switch_in" | "switch_out" | "dividend_payout" | "dividend_reinvestment" | "bonus" | "reversal" | "other";
export type CasTransaction = { date: string; type: CasTransactionType; units: number | null; amount: number | null; nav: number | null; description: string; reference?: string | null };
export type AmfiScheme = { id?: string; code: string; name: string; amc?: string | null; isin?: string | null; plan?: string | null; option?: string | null };
export type SchemeCandidate = { scheme: AmfiScheme; method: "code" | "isin" | "attributes" | "fuzzy" };

const clean = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const numeric = (n: unknown): number | null => n === null || n === undefined || n === "" || !Number.isFinite(Number(n)) ? null : Number(n);

export function classifyCasTransaction(description: string): CasTransactionType {
  const d = clean(description);
  if (/\b(reversal|reversed|correction|cancelled)\b/.test(d)) return "reversal";
  if (/\b(switch\s*in|switch in|stp in)\b/.test(d)) return "switch_in";
  if (/\b(switch\s*out|swp|stp out)\b/.test(d)) return "switch_out";
  if (/\b(dividend|idcw)\b/.test(d) && /\b(reinvest|reinvestment|reinv)\b/.test(d)) return "dividend_reinvestment";
  if (/\b(dividend|idcw)\b/.test(d)) return "dividend_payout";
  if (/\b(bonus)\b/.test(d)) return "bonus";
  if (/\b(redeem|redemption|withdrawal|swp)\b/.test(d)) return "redemption";
  if (/\b(purchase|subscription|sip|additional|investment|allotment)\b/.test(d)) return "purchase";
  return "other";
}

export function normalizeCasTransaction(input: { date: string; description: string; units?: unknown; amount?: unknown; nav?: unknown; reference?: string | null }): CasTransaction {
  const date = input.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error("Transaction date must be YYYY-MM-DD.");
  const units = numeric(input.units), amount = numeric(input.amount), nav = numeric(input.nav);
  for (const n of [units, amount, nav]) if (n !== null && n < 0) throw new Error("Transaction units, amount and NAV must be non-negative.");
  return { date, type: classifyCasTransaction(input.description), units, amount, nav, description: input.description.trim(), reference: input.reference?.trim() || null };
}

/** Unit reconciliation is deliberately non-forcing: unknown transaction units
 * and non-unit transactions are excluded and surfaced to the caller. */
export function reconcileUnits(opening: number | null, statedClosing: number | null, transactions: CasTransaction[]) {
  if (opening === null || statedClosing === null) return { calculatedClosing: null, difference: null, reconciled: false, excluded: transactions.length, reason: "Opening or closing units are missing." };
  const signed: Partial<Record<CasTransactionType, number>> = { purchase: 1, switch_in: 1, bonus: 1, dividend_reinvestment: 1, redemption: -1, switch_out: -1 };
  let calculatedClosing = opening, excluded = 0;
  for (const t of transactions) {
    if (!signed[t.type] || t.units === null) { excluded++; continue; }
    calculatedClosing += (signed[t.type] ?? 0) * t.units;
  }
  const difference = statedClosing - calculatedClosing;
  return { calculatedClosing, difference, reconciled: excluded === 0 && Math.abs(difference) <= 0.01, excluded, reason: excluded ? `${excluded} transaction(s) lacked supported unit effects.` : Math.abs(difference) > 0.01 ? "Calculated units differ from the stated closing balance." : null };
}

/** Returns all candidates at the strongest available identity level. Fuzzy
 * candidates are suggestions only and never count as a confirmed match. */
export function matchAmfiScheme(input: { code?: string | null; isin?: string | null; name: string; amc?: string | null; plan?: string | null; option?: string | null }, schemes: AmfiScheme[]): { status: "matched" | "ambiguous" | "unmatched"; method: SchemeCandidate["method"] | null; candidates: SchemeCandidate[] } {
  const exact = (method: SchemeCandidate["method"], predicate: (s: AmfiScheme) => boolean) => schemes.filter(predicate).map(scheme => ({ scheme, method }));
  const code = input.code?.trim();
  if (code) { const matches = exact("code", s => s.code === code); if (matches.length) return result(matches); }
  const isin = input.isin?.trim().toUpperCase();
  if (isin) { const matches = exact("isin", s => s.isin?.trim().toUpperCase() === isin); if (matches.length) return result(matches); }
  const name = clean(input.name), amc = clean(input.amc ?? ""), plan = clean(input.plan ?? ""), option = clean(input.option ?? "");
  const exactAttrs = exact("attributes", s => clean(s.name) === name && (!amc || clean(s.amc ?? "") === amc) && (!plan || clean(s.plan ?? "") === plan) && (!option || clean(s.option ?? "") === option));
  if (exactAttrs.length) return result(exactAttrs);
  if (name.length < 8) return { status: "unmatched", method: null, candidates: [] };
  const words = new Set(name.split(" ").filter(w => w.length > 2));
  const suggestions = schemes.map(scheme => {
    const candidateWords = new Set(clean(scheme.name).split(" ").filter(w => w.length > 2));
    const common = [...words].filter(w => candidateWords.has(w)).length;
    const similarity = common / Math.max(1, new Set([...words, ...candidateWords]).size);
    return { scheme, similarity };
  }).filter(x => x.similarity >= 0.7 && (!amc || clean(x.scheme.amc ?? "").includes(amc) || amc.includes(clean(x.scheme.amc ?? "")))).sort((a,b) => b.similarity - a.similarity).slice(0, 5).map(x => ({ scheme: x.scheme, method: "fuzzy" as const }));
  return suggestions.length ? { status: "ambiguous", method: "fuzzy", candidates: suggestions } : { status: "unmatched", method: null, candidates: [] };
}
function result(candidates: SchemeCandidate[]) { return { status: candidates.length === 1 ? "matched" as const : "ambiguous" as const, method: candidates[0].method, candidates }; }

export type CashFlow = { date: string; amount: number };
/** XIRR via bracketed bisection. Null means insufficient, invalid, or no unique
 * root in the practical [-99.99%, 1000%] range. */
export function calculateXirr(flows: CashFlow[]): number | null {
  const valid = flows.filter(f => Number.isFinite(f.amount) && Number.isFinite(Date.parse(`${f.date}T00:00:00Z`))).sort((a,b) => a.date.localeCompare(b.date));
  if (valid.length < 2 || !valid.some(f => f.amount < 0) || !valid.some(f => f.amount > 0)) return null;
  const first = Date.parse(`${valid[0].date}T00:00:00Z`);
  const npv = (rate: number) => valid.reduce((sum, f) => sum + f.amount / (1 + rate) ** ((Date.parse(`${f.date}T00:00:00Z`) - first) / 86400000 / 365), 0);
  let lo = -0.9999, hi = 10, flo = npv(lo), fhi = npv(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2, fm = npv(mid); if (Math.abs(fm) < 1e-8) return mid; if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return (lo + hi) / 2;
}

export function holdingReturns(units: number | null, nav: number | null, invested: number | null) {
  const marketValue = units !== null && nav !== null ? units * nav : null;
  const gain = marketValue !== null && invested !== null ? marketValue - invested : null;
  return { marketValue, gain, absoluteReturnPercent: gain !== null && invested !== null && invested > 0 ? gain / invested * 100 : null };
}
