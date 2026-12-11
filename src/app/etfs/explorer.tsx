"use client";
import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/format";

export type EtfRow = { scheme_code: number; scheme_name: string; category: string | null; scheme_type: string | null; plan_type: string | null; option_type: string | null; nav: number | string | null; nav_date: string | null };
export function EtfExplorer({ initialFunds }: { initialFunds: EtfRow[] }) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const funds = words.length ? initialFunds.filter((fund) => { const text = `${fund.scheme_name} ${fund.category ?? ""} ${fund.scheme_code}`.toLowerCase(); return words.every((word) => text.includes(word)); }) : initialFunds;
  const status = words.length ? `${funds.length} ETF schemes matched.` : "";
  return <section className="panel overflow-hidden">
    <div className="border-b border-line p-4"><label className="sr-only" htmlFor="etf-search">Search ETFs</label><input id="etf-search" className="field" placeholder="Search ETF or fund house" value={query} onChange={e => setQuery(e.target.value)} /></div>
    <p role="status" className="px-5 pt-3 text-xs text-muted">{status || `Showing ${funds.length} ETF schemes from AMFI.`}</p>
    {funds.length ? <ul className="divide-y divide-line">{funds.map(fund => <li key={fund.scheme_code}><Link href={`/etfs/${fund.scheme_code}`} className="grid gap-2 px-5 py-4 hover:bg-canvas sm:grid-cols-[1fr_14rem_8rem] sm:items-center">
      <span><b className="block">{fund.scheme_name}</b><span className="text-xs text-muted">AMFI scheme {fund.scheme_code}</span></span>
      <span className="text-sm">{fund.category ?? fund.scheme_type ?? "Classification not stated"}<span className="block text-xs text-muted">{[fund.plan_type, fund.option_type].filter(Boolean).join(" · ")}</span></span>
      <span className="sm:text-right"><b className="text-sm">{fund.nav == null ? "NAV unavailable" : money(Number(fund.nav))}</b><span className="block text-xs text-muted">{fund.nav_date ?? "No NAV date"}</span></span>
    </Link></li>)}</ul> : <p className="p-6 text-sm text-muted">No ETF scheme matches are available. Try a more specific fund or issuer name.</p>}
  </section>;
}
