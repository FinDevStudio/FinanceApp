import { matchAmfiScheme, type AmfiScheme } from "@/lib/core/cas";
import type { CasProvider } from "@/lib/cas/pdf";

export type CasSchemeRecord = {
  isin: string | null;
  originalSchemeName: string;
  scheme: AmfiScheme | null;
  status: "matched" | "ambiguous" | "unmatched";
};

/** The currently supported deterministic identity parser. It only confirms a
 * scheme from an exact AMFI ISIN; fuzzy text is presented for review. It does
 * not infer balances or transactions from unlabeled table columns. */
export function identifyCasSchemes(text: string, schemes: AmfiScheme[]) {
  const matches: CasSchemeRecord[] = [];
  const seen = new Set<string>();
  const isinRe = /\bIN[A-Z0-9]{10}\b/gi;
  for (const match of text.matchAll(isinRe)) {
    const isin = match[0].toUpperCase();
    const index = match.index ?? 0;
    const key = isin;
    if (seen.has(key)) continue;
    seen.add(key);
    const context = text.slice(Math.max(0, index - 320), Math.min(text.length, index + 700));
    const result = matchAmfiScheme({ isin, name: context }, schemes);
    const chosen = result.status === "matched" ? result.candidates[0].scheme : null;
    matches.push({ isin, originalSchemeName: chosen?.name ?? "Scheme name not extracted", scheme: chosen, status: result.status });
  }
  return { schemes: matches, unmatchedIsins: matches.filter(x => x.status !== "matched").length };
}

export function identifyCasMetadata(detectedProvider: CasProvider) {
  return {
    provider: detectedProvider,
    statementDate: null,
    investorDetails: "not extracted",
    folios: "not extracted",
    transactions: { status: "not parsed", reason: "Transaction layouts vary by provider and are not accepted without a validated parser." },
    balances: { status: "not parsed", reason: "Unit and valuation tables are not accepted without a validated layout parser." },
  };
}
