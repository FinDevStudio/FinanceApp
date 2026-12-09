import { unstable_cache } from "next/cache";
import { normalizeGNewsArticles, type NewsFeed } from "@/lib/news-normalize";

export { normalizeGNewsArticles } from "@/lib/news-normalize";

async function loadNews(apiKey: string): Promise<NewsFeed> {
  const endpoint = new URL("https://gnews.io/api/v4/search");
  endpoint.searchParams.set("q", "(India AND (finance OR market OR stocks OR NSE OR BSE OR RBI OR rupee OR IPO OR funds)) OR (stocks OR equities OR ETF OR bonds OR earnings OR inflation OR GDP OR forex OR Fed)");
  endpoint.searchParams.set("lang", "en");
  endpoint.searchParams.set("max", "10");
  endpoint.searchParams.set("sortby", "publishedAt");
  endpoint.searchParams.set("in", "title,description");
  endpoint.searchParams.set("nullable", "description,image");
  endpoint.searchParams.set("apikey", apiKey);
  const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`GNews search request failed (${response.status})`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { articles?: unknown }).articles)) throw new Error("GNews returned an invalid news response");
  return { articles: normalizeGNewsArticles(payload), refreshedAt: new Date().toISOString() };
}

const cachedNews = unstable_cache(loadNews, ["gnews-market-news-v1"], { revalidate: 900 });

export async function getFinancialNews(): Promise<NewsFeed> {
  const apiKey = process.env.GNEWS_API_KEY?.trim();
  if (!apiKey) throw new Error("Financial news is not configured");
  return cachedNews(apiKey);
}
