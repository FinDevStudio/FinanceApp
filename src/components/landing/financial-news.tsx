"use client";

import { useEffect, useState } from "react";
import type { FinancialNews, NewsFeed } from "@/lib/news-normalize";

type FeedState = { status: "loading" } | { status: "loaded"; feed: NewsFeed } | { status: "error" };

function NewsImage({ article }: { article: FinancialNews }) {
  const [failed, setFailed] = useState(false);
  if (!article.image || failed) return <div aria-hidden="true" className="grid h-36 place-items-center bg-band text-3xl font-bold text-onband/50">₹</div>;
  return <img src={article.image} alt="" loading="lazy" className="h-36 w-full object-cover" onError={() => setFailed(true)} />;
}

function NewsSkeleton() {
  return <div aria-label="Loading financial news" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="panel overflow-hidden"><div className="h-36 animate-pulse bg-canvas" /><div className="space-y-3 p-5"><div className="h-3 w-24 animate-pulse rounded bg-canvas" /><div className="h-5 animate-pulse rounded bg-canvas" /><div className="h-5 w-4/5 animate-pulse rounded bg-canvas" /><div className="h-3 w-32 animate-pulse rounded bg-canvas" /></div></div>)}</div>;
}

export function FinancialNews() {
  const [state, setState] = useState<FeedState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/news", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("News is unavailable");
        return response.json() as Promise<NewsFeed>;
      })
      .then((feed) => setState({ status: "loaded", feed }))
      .catch(() => { if (!controller.signal.aborted) setState({ status: "error" }); });
    return () => controller.abort();
  }, []);

  return <section className="bg-canvas" aria-labelledby="financial-news-title">
    <div className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-brand">Market briefing</p><h2 id="financial-news-title" className="text-4xl font-bold md:text-6xl">Latest Financial News</h2></div>
        {state.status === "loaded" && <p className="text-xs text-muted">Feed refreshed {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(state.feed.refreshedAt))} IST</p>}
      </div>
      <div className="mt-10">
        {state.status === "loading" ? <NewsSkeleton /> : state.status === "error" ? <div role="status" className="panel p-6 text-sm text-muted">Financial news is temporarily unavailable. Please check back shortly.</div> : state.feed.articles.length === 0 ? <div role="status" className="panel p-6 text-sm text-muted">No relevant financial news is available right now.</div> :
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{state.feed.articles.map((article) => <article key={article.id} className="panel overflow-hidden transition-shadow hover:shadow-card">
            <NewsImage article={article} />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3"><span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-brand">{article.category}</span><time className="text-right text-xs text-muted" dateTime={article.publishedAt}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(article.publishedAt))}</time></div>
              <h3 className="mt-4 text-lg font-bold leading-snug"><a href={article.url} target="_blank" rel="noopener noreferrer" className="hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">{article.headline}<span className="sr-only"> (opens in a new tab)</span></a></h3>
              {article.summary && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted">{article.summary}</p>}
              {article.source && <p className="mt-4 border-t border-line pt-3 text-xs font-medium text-muted">{article.source}</p>}
            </div>
          </article>)}</div>}
      </div>
    </div>
  </section>;
}
