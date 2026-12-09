export type FinancialNews = {
  id: string;
  headline: string;
  summary: string | null;
  source: string | null;
  publishedAt: string;
  category: string;
  image: string | null;
  url: string;
};

export type NewsFeed = { articles: FinancialNews[]; refreshedAt: string };

type GNewsArticle = {
  description?: unknown; id?: unknown; image?: unknown; publishedAt?: unknown;
  source?: unknown; title?: unknown; url?: unknown;
};

const FINANCIAL_TERMS = /\b(financ\w*|market\w*|stock\w*|share\w*|equity|equities|invest\w*|fund\w*|etf\w*|ipo|nse|bse|sensex|nifty|rupee|rbi|reserve bank|bank\w*|econom\w*|inflation|gdp|bond\w*|yield\w*|earnings|quarterly results|dividend|merger|acquisition|takeover|commodit\w*|crude oil|gold price|central bank|fed rate|nasdaq|dow jones|s\&p 500|forex|currency|bitcoin|ethereum|crypto)\b/i;
const INDIA_TERMS = /\b(india|indian|nse|bse|sensex|nifty|rupee|rbi|reserve bank|sebi|mumbai|delhi|adani|ambani|reliance|tata|infosys|hdfc|icici|sbi|bharat)\b/i;
const CRYPTO_TERMS = /\b(crypto|cryptocurrency|bitcoin|ethereum)\b/i;
const FOREX_TERMS = /\b(forex|currency|currencies|exchange rate)\b/i;
const CORPORATE_ACTION_TERMS = /\b(merger|acquisition|takeover)\b/i;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function safeUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

function normalizeHeadline(value: string) {
  return value.normalize("NFKD").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function normalizeGNewsArticles(payload: unknown): FinancialNews[] {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { articles?: unknown }).articles)) return [];
  const unique = new Map<string, FinancialNews>();
  const urls = new Set<string>();
  for (const value of (payload as { articles: GNewsArticle[] }).articles) {
    if (!value || typeof value !== "object") continue;
    const headline = text(value.title);
    const url = safeUrl(value.url);
    const publishedAt = text(value.publishedAt);
    const publishedMs = publishedAt ? Date.parse(publishedAt) : NaN;
    if (!headline || !url || !Number.isFinite(publishedMs) || publishedMs <= 0) continue;
    const description = text(value.description);
    const context = `${headline} ${description ?? ""}`;
    if (!FINANCIAL_TERMS.test(context)) continue;
    const normalized = normalizeHeadline(headline);
    if (!normalized) continue;
    const urlKey = url.toLocaleLowerCase();
    if (urls.has(urlKey) || unique.has(normalized)) continue;
    const source = value.source && typeof value.source === "object" ? text((value.source as { name?: unknown }).name) : null;
    const article: FinancialNews = {
      id: String(typeof value.id === "number" || typeof value.id === "string" ? value.id : url),
      headline, url, publishedAt: new Date(publishedMs).toISOString(),
      summary: description, source,
      category: INDIA_TERMS.test(context) ? "India markets" : CORPORATE_ACTION_TERMS.test(context) ? "Corporate actions" : FOREX_TERMS.test(context) ? "Currencies" : CRYPTO_TERMS.test(context) ? "Digital assets" : "Global markets",
      image: safeUrl(value.image),
    };
    unique.set(normalized, article);
    urls.add(urlKey);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 10);
}
