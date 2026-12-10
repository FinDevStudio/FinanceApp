import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { fetchGdelt } from "@/lib/jobs/sources";
import { keptNews, normalizeGdelt, type NewsFeed, type Region } from "@/lib/news-normalize";

const live = unstable_cache(async (region: Region): Promise<NewsFeed> => {
  // One try only: a person is waiting.
  const articles = normalizeGdelt(await fetchGdelt(region, 1));
  if (!articles.length) throw new Error("No headlines came back");
  return { articles, refreshedAt: new Date().toISOString() };
}, ["gdelt-news-v1"], { revalidate: 900 });

/** Headlines saved by the news job. Until there are some, they are read directly. */
export async function getNews(region: Region): Promise<NewsFeed> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data } = await db.from("news_articles").select("headline,url,source,image,published_at,fetched_at").eq("region", region).order("published_at", { ascending: false }).limit(24);
    if (data?.length) {
      return {
        articles: data.map((r) => ({ headline: r.headline, url: r.url, source: r.source, image: r.image, publishedAt: r.published_at })),
        refreshedAt: data.reduce((max, r) => (r.fetched_at > max ? r.fetched_at : max), data[0].fetched_at),
      };
    }
  }
  return keptNews(region) ?? live(region);
}
