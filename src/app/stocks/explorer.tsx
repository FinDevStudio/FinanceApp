"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STOCKS, tickerOf } from "@/lib/stocks";

export function StockExplorer() {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const text = query.trim().toLowerCase();
  const found = STOCKS.filter((s) => !text || s.name.toLowerCase().includes(text) || s.symbol.toLowerCase().includes(tickerOf(text).toLowerCase() || text));
  const ticker = tickerOf(query);
  return (
    <>
      <form className="panel mb-5 flex flex-wrap gap-3 p-3" onSubmit={(e) => { e.preventDefault(); const to = found[0]?.symbol ?? ticker; if (to) router.push(`/stocks/${to}`); }}>
        <input aria-label="Search a company or BSE ticker" className="field min-w-52 flex-1" placeholder="Search a company or type a BSE ticker" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn-primary">Open</button>
      </form>
      {ticker && !STOCKS.some((s) => s.symbol === ticker) && <p className="mb-4 text-sm"><Link className="font-semibold text-brand" href={`/stocks/${ticker}`}>Open the BSE ticker {ticker}</Link></p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {found.map((s) => <li key={s.symbol}><Link href={`/stocks/${s.symbol}`} className="panel block p-4 hover:border-brand"><span className="block font-semibold">{s.name}</span><span className="text-xs text-muted">{s.symbol.replace("M_M", "M&M").replace("_", "-")}</span></Link></li>)}
      </ul>
    </>
  );
}
