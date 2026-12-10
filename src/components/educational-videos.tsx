"use client";
import { useEffect, useState } from "react";

type Video = { id: string; title: string; channelTitle: string; thumbnail: string | null; url: string; embedUrl: string };
export function EducationalVideos({ slug, articleTitle }: { slug: string; articleTitle: string }) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "unavailable" | "error">("loading");
  useEffect(() => {
    let live = true;
    fetch(`/api/learn/videos?slug=${encodeURIComponent(slug)}`).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Video search failed");
      if (!live) return;
      if (body.configured === false) { setState("unavailable"); return; }
      const rows = body.videos as Video[];
      setVideos(rows); setState(rows.length ? "ready" : "empty");
    }).catch(() => { if (live) setState("error"); });
    return () => { live = false; };
  }, [slug]);
  if (state === "empty") return null;
  return <section className="panel p-5 md:p-6" aria-labelledby={`educational-videos-${slug}`}>
    <h2 id={`educational-videos-${slug}`} className="text-lg font-bold">For: {articleTitle}</h2>
    {state === "loading" && <p className="mt-2 text-sm text-muted">Loading related videos…</p>}
    {state === "unavailable" && <p className="mt-2 text-sm text-muted">Video search is not configured for this article yet. The site administrator needs to add a YouTube API key and an article search phrase.</p>}
    {state === "error" && <p className="mt-2 text-sm text-muted">Videos are temporarily unavailable.</p>}
    {state === "ready" && <ul className="mt-3 grid grid-cols-1 gap-4">{videos.map(video => <li key={video.id} className="overflow-hidden rounded-xl border border-line bg-canvas">
      {active === video.id ? <iframe className="aspect-video w-full" src={video.embedUrl} title={video.title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        : <button type="button" onClick={() => setActive(video.id)} className="block w-full text-left"><span className="relative block aspect-video bg-ink/10">{video.thumbnail && <img src={video.thumbnail} alt={`Thumbnail for ${video.title}`} loading="lazy" className="h-full w-full object-cover" />}<span className="absolute bottom-2 right-2 rounded-lg bg-night/80 px-3 py-1 text-sm font-semibold text-white">Play video</span></span><span className="block p-3"><b className="block text-sm">{video.title}</b><span className="mt-1 block text-xs text-muted">{video.channelTitle}</span></span></button>}
      <a href={video.url} target="_blank" rel="noopener noreferrer" className="block border-t border-line px-3 py-2 text-xs font-semibold text-brand underline">Open on YouTube</a>
    </li>)}</ul>}
    <p className="mt-3 text-xs text-muted">Video results are provided by YouTube for additional learning. Read the article and official references first; a video search result is not a recommendation.</p>
  </section>;
}
