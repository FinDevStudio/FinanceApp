export type Region = "india" | "world";
export type FinancialNews = { headline: string; source: string | null; publishedAt: string; image: string | null; url: string };
export type NewsFeed = { articles: FinancialNews[]; refreshedAt: string };

const FINANCIAL_TERMS = /\b(financ\w*|market\w*|stock\w*|share\w*|equit\w*|invest\w*|funds?|etfs?|ipo|nse|bse|sensex|nifty|rupee|rbi|reserve bank|bank\w*|econom\w*|inflation|gdp|bonds?|yields?|earnings|results|dividend|merger|acquisition|gold|crude|oil|fed|nasdaq|dow|forex|currency|rates?)\b/i;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function webUrl(value: unknown): string | null {
  try {
    const url = new URL(text(value) ?? "");
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

/** GDELT writes times as 20261210T041500Z, and puts spaces before punctuation. */
export function normalizeGdelt(payload: unknown, limit = 24): FinancialNews[] {
  const rows = (payload as { articles?: unknown } | null)?.articles;
  if (!Array.isArray(rows)) return [];
  const unique = new Map<string, FinancialNews>();
  for (const row of rows as Record<string, unknown>[]) {
    const headline = text(row?.title)?.replace(/\s+([,.:;!?%)])/g, "$1").replace(/([(₹$])\s+/g, "$1").replace(/(\d)\s*([.,])\s+(\d)/g, "$1$2$3");
    const url = webUrl(row?.url);
    const when = text(row?.seendate)?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
    const time = when ? Date.parse(when) : NaN;
    if (!headline || !url || !Number.isFinite(time) || !FINANCIAL_TERMS.test(headline)) continue;
    // The same story is often carried by several sites.
    const key = headline.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 60);
    if (!key || unique.has(key)) continue;
    unique.set(key, { headline, url, publishedAt: new Date(time).toISOString(), source: text(row.domain)?.replace(/^www\./, "") ?? null, image: webUrl(row.socialimage) });
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, limit);
}

// The last good headlines, kept in memory in case the database has none.
const store = globalThis as typeof globalThis & { fundscopeNews?: Partial<Record<Region, NewsFeed>> };
export const keepNews = (region: Region, articles: FinancialNews[]) => { (store.fundscopeNews ??= {})[region] = { articles, refreshedAt: new Date().toISOString() }; };
export const keptNews = (region: Region) => store.fundscopeNews?.[region];
