"use client";
import { useMemo, useState } from "react";
import { IpoCard } from "@/components/ipo-card";
import { stage, type IpoStage } from "@/lib/core/ipo";
import type { Ipo } from "@/lib/market";

type Tab = "open" | "upcoming" | "closed" | "listed" | "calendar";

const TABS: { key: Tab; label: string; stages: IpoStage[]; empty: string }[] = [
  { key: "open", label: "Open", stages: ["open"], empty: "No IPO is accepting applications right now." },
  { key: "upcoming", label: "Upcoming", stages: ["upcoming"], empty: "No upcoming IPOs have been announced." },
  { key: "closed", label: "Closed", stages: ["closed", "awaiting_listing", "withdrawn", "cancelled"], empty: "No closed IPOs are waiting to list." },
  { key: "listed", label: "Listed", stages: ["recently_listed", "historical"], empty: "No listed IPOs in our records yet." },
  { key: "calendar", label: "Calendar", stages: [], empty: "No dated IPO events." },
];

const order: Partial<Record<Tab, (a: Ipo, b: Ipo) => number>> = {
  open: (a, b) => (a.close_date ?? "9").localeCompare(b.close_date ?? "9"),
  upcoming: (a, b) => (a.open_date ?? "9").localeCompare(b.open_date ?? "9"),
  closed: (a, b) => (b.close_date ?? "").localeCompare(a.close_date ?? ""),
  listed: (a, b) => (b.listing_date ?? "").localeCompare(a.listing_date ?? ""),
};

export function IpoExplorer({ ipos }: { ipos: Ipo[] }) {
  const [tab, setTab] = useState<Tab>(() => (ipos.some((i) => stage(i) === "open") ? "open" : "upcoming"));
  const [query, setQuery] = useState("");
  const [board, setBoard] = useState("all");
  const filtered = useMemo(() => ipos.filter((i) => (board === "all" || i.kind === board) && i.name.toLowerCase().includes(query.trim().toLowerCase())), [ipos, board, query]);
  const groups = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, filtered.filter((i) => t.stages.includes(stage(i))).sort(order[t.key])])) as Record<Tab, Ipo[]>, [filtered]);
  const events = useMemo(() => {
    const from = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    return filtered.flatMap((ipo) => ([["Opens", ipo.open_date], ["Closes", ipo.close_date], ["Allotment", ipo.allotment_date], ["Listing", ipo.listing_date]] as const)
      .flatMap(([event, date]) => (date && date >= from ? [{ date, event, ipo }] : []))).sort((a, b) => a.date.localeCompare(b.date));
  }, [filtered]);

  if (!ipos.length) return <section className="panel p-6"><h2 className="text-xl">No IPOs loaded yet</h2><p className="mt-2 text-sm text-muted">They appear here after the next IPO update.</p></section>;

  const current = TABS.find((t) => t.key === tab)!;
  return (
    <>
      <div className="panel mb-5 flex flex-wrap items-center gap-3 p-3">
        <div role="group" aria-label="IPO list" className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button key={t.key} type="button" aria-pressed={tab === t.key} onClick={() => setTab(t.key)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t.key ? "bg-ink text-canvas" : "text-muted hover:text-ink"}`}>
              {t.label}{t.key !== "calendar" && <span className="ml-1.5 opacity-70">{groups[t.key].length}</span>}
            </button>
          ))}
        </div>
        <input aria-label="Search company" className="field min-w-40 flex-1 py-2" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search company" />
        <select aria-label="Board" className="field w-auto py-2" value={board} onChange={(e) => setBoard(e.target.value)}>
          <option value="all">Mainboard and SME</option><option value="Mainboard">Mainboard</option><option value="SME">SME</option>
        </select>
      </div>

      {tab === "calendar" ? (
        <section className="panel divide-y divide-line px-5">
          {!events.length && <p className="py-5 text-sm text-muted">{current.empty}</p>}
          {events.map((e, i) => (
            <div key={`${e.ipo.id}-${e.event}-${i}`} className="grid grid-cols-[6rem_1fr_auto] items-center gap-3 py-3 text-sm">
              <time className="font-bold tabular-nums">{new Date(`${e.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</time>
              <span className="min-w-0 font-semibold">{e.ipo.name}</span>
              <span className="text-muted">{e.event}</span>
            </div>
          ))}
        </section>
      ) : groups[tab].length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{groups[tab].slice(0, 60).map((ipo) => <IpoCard key={ipo.id} ipo={ipo} />)}</div>
      ) : (
        <p className="panel p-6 text-sm text-muted">{query || board !== "all" ? "Nothing matches." : current.empty}</p>
      )}
    </>
  );
}
