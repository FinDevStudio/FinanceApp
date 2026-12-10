import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPublishedArticle } from "@/lib/learn";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Video = { id: string; title: string; channelTitle: string; thumbnail: string | null; publishedAt: string | null; url: string; embedUrl: string };
type YouTubeResponse = {
  items?: {
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
      thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
    };
  }[];
};

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim().slice(0, 120) ?? "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ videos: [] }, { status: 400 });
  const article = await getPublishedArticle(slug);
  if (!article) return NextResponse.json({ error: "Article not found." }, { status: 404 });
  const query = article.video_search_query?.trim().slice(0, 180);
  const apiKey = process.env.YOUTUBE_API_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const cacheDb = await createClient();
  if (!query || !apiKey || !serviceKey || !cacheDb) return NextResponse.json({ videos: [], configured: false }, { headers: { "Cache-Control": "private, no-store" } });

  const hash = createHash("sha256").update(query.toLowerCase()).digest("hex");
  const now = new Date().toISOString();
  const cached = await cacheDb.from("learn_video_cache").select("results,expires_at").eq("query_hash", hash).gt("expires_at", now).maybeSingle();
  if (!cached.error && cached.data) return NextResponse.json({ videos: cached.data.results, cached: true, expiresAt: cached.data.expires_at }, { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } });

  const url = new URL("https://youtube.googleapis.com/youtube/v3/search");
  for (const [key, value] of Object.entries({ key: apiKey, part: "snippet", q: query, type: "video", maxResults: "3", regionCode: "IN", relevanceLanguage: "en", safeSearch: "moderate", videoEmbeddable: "true" })) url.searchParams.set(key, value);
  let response: Response;
  try { response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) }); }
  catch { return NextResponse.json({ error: "Educational videos are temporarily unavailable." }, { status: 502 }); }
  if (!response.ok) return NextResponse.json({ error: "Educational videos are temporarily unavailable." }, { status: 502 });
  const payload = await response.json() as YouTubeResponse;
  const videos: Video[] = (payload.items ?? []).flatMap(item => {
    const id = item.id?.videoId, snippet = item.snippet;
    if (!id || !snippet?.title) return [];
    return [{ id, title: snippet.title, channelTitle: snippet.channelTitle ?? "YouTube channel", thumbnail: snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? null, publishedAt: snippet.publishedAt ?? null, url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` }];
  });
  const hours = Math.min(720, Math.max(24, Number(process.env.YOUTUBE_CACHE_HOURS || 168)));
  const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  const { error: saveError } = await adminClient().from("learn_video_cache").upsert({ query_hash: hash, search_query: query, results: videos, fetched_at: now, expires_at: expiresAt }, { onConflict: "query_hash" });
  if (saveError) return NextResponse.json({ error: "Video results could not be cached." }, { status: 503 });
  return NextResponse.json({ videos, cached: false, expiresAt }, { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } });
}
