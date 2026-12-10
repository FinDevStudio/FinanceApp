"use client";
import Link from "next/link";
import { useState } from "react";
import { PageShell } from "@/components/page-shell";
import { day, money } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export type WatchItem = { watchlistId: string; schemeId: string; scheme_code: number; scheme_name: string; nav: string | number | null; nav_date: string | null; category: string | null; plan_type: string | null; option_type: string | null };

export function WatchlistView({ items: initial }: { items: WatchItem[] }) {
  const [items, setItems] = useState(initial);
  const [message, setMessage] = useState("");
  async function remove(item: WatchItem) {
    const { error } = await createClient().from("user_watchlist_schemes").delete().eq("watchlist_id", item.watchlistId).eq("scheme_id", item.schemeId);
    if (error) setMessage("Could not remove that fund. Try again.");
    else setItems(current => current.filter(row => row.schemeId !== item.schemeId));
  }
  return <PageShell title="My Watchlist" intro="Your saved fund schemes. This list is private to your account.">
    {message && <p role="alert" className="panel mb-4 p-4 text-sm">{message}</p>}
    <section className="panel overflow-hidden">
      {!items.length ? <div className="p-6"><p className="font-semibold">Your watchlist is empty.</p><p className="mt-2 text-sm text-muted">Open a fund page and choose “Save to watchlist”.</p><Link href="/funds" className="btn-primary mt-4">Explore funds</Link></div>
        : <ul className="divide-y divide-line">{items.map(item => <li key={item.schemeId} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <Link href={`/funds/${item.scheme_code}`} className="min-w-0 flex-1"><b className="block">{item.scheme_name}</b><span className="text-xs text-muted">{[item.category, item.plan_type, item.option_type].filter(Boolean).join(" · ")}</span></Link>
          <span className="text-right text-sm"><b>{item.nav == null ? "NAV unavailable" : money(Number(item.nav))}</b><span className="block text-xs text-muted">{day(item.nav_date)}</span></span>
          <button type="button" onClick={() => remove(item)} className="rounded-full border border-line px-3 py-2 text-sm">Remove</button>
        </li>)}</ul>}
    </section>
  </PageShell>;
}
