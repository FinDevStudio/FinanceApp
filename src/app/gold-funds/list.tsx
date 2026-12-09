"use client";
import Link from "next/link";
import { useState } from "react";
import { day, money } from "@/lib/format";

export type GoldFund = { scheme_code: number; scheme_name: string; nav: string | null; nav_date: string | null; plan_type: string | null; option_type: string | null };

const isEtf = (name: string) => /\betf\b|exchange traded/i.test(name) && !/fund of funds?|\bfof\b|savings/i.test(name);
const TABS = ["All", "ETFs", "Funds"] as const;

export function GoldFundList({ funds }: { funds: GoldFund[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("All");
  const [search, setSearch] = useState("");
  const shown = funds.filter((f) =>
    (tab === "All" || isEtf(f.scheme_name) === (tab === "ETFs")) && f.scheme_name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <div role="group" aria-label="Type" className="flex gap-1">
          {TABS.map((name) => (
            <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === name ? "bg-ink text-canvas" : "text-muted hover:text-ink"}`}>{name}</button>
          ))}
        </div>
        <input aria-label="Search gold funds" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name" className="field min-w-48 flex-1" />
      </div>
      <p role="status" className="px-5 pt-3 text-xs text-muted">{shown.length} options</p>
      <ul className="divide-y divide-line">
        {shown.map((f) => (
          <li key={f.scheme_code}>
            <Link href={`/funds/${f.scheme_code}`} className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-canvas">
              <span className="min-w-0">
                <span className="block font-semibold">{f.scheme_name}</span>
                <span className="block text-xs text-muted">{[isEtf(f.scheme_name) ? "ETF" : "Fund", f.plan_type, f.option_type].filter(Boolean).join(", ")}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-display text-xl font-bold tabular-nums">{f.nav == null ? "No price" : money(Number(f.nav))}</span>
                <span className="block text-xs text-muted">{day(f.nav_date)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="p-12 text-center text-sm text-muted">No gold funds match.</p>}
    </section>
  );
}
