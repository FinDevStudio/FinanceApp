"use client";
import { useEffect, useState } from "react";
import type { NewsFeed, Region } from "@/lib/news-normalize";
import { indiaTime } from "@/lib/format";

type State = { status: "loading" } | { status: "error" } | { status: "done"; feed: NewsFeed };

export function NewsList({ limit = 24 }: { limit?: number }) {
  const [region, setRegion] = useState<Region>("india");
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetch(`/api/news?region=${region}`, { signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); setState({ status: "done", feed: (await r.json()) as NewsFeed }); })
      .catch(() => { if (!controller.signal.aborted) setState({ status: "error" }); });
    return () => controller.abort();
  }, [region]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Region" className="flex gap-1 rounded-full border border-line bg-surface p-1">
          {([["india", "India"], ["world", "World"]] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={region === key} onClick={() => setRegion(key)}
              className={`rounded-full px-5 py-1.5 text-sm font-semibold ${region === key ? "bg-ink text-canvas" : "text-muted hover:text-ink"}`}>{label}</button>
          ))}
        </div>
        <p className="text-xs text-muted">
          {state.status === "done" && `Updated ${indiaTime(state.feed.refreshedAt)}. `}
          Headlines via the <a href="https://www.gdeltproject.org" target="_blank" rel="noopener noreferrer" className="underline">GDELT Project</a>.
        </p>
      </div>

      {state.status === "loading" ? (
        <div aria-label="Loading news" className="mt-4 grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="panel h-24 animate-pulse" />)}</div>
      ) : state.status === "error" ? (
        <p role="status" className="panel mt-4 p-5 text-sm text-muted">News is temporarily unavailable. Try again in a few minutes.</p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {state.feed.articles.slice(0, limit).map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="panel flex h-full items-start gap-4 p-4 transition-colors hover:border-brand">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{a.headline}</span>
                  <span className="mt-2 block text-xs text-muted">{[a.source, indiaTime(a.publishedAt)].filter(Boolean).join(", ")}</span>
                </span>
                {a.image && <img src={a.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} className="size-20 shrink-0 rounded-xl object-cover" />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
