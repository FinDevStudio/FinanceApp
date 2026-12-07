"use client";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { Fund } from "@/lib/funds";

type FundRow = Fund & { scheme_type?: string | null; plan_type?: string | null; option_type?: string | null; isin?: string | null };
export function FundExplorer({ initialFunds, updatedAt }: { initialFunds: FundRow[]; updatedAt: string | null }) {
  const [funds, setFunds] = useState<FundRow[]>(initialFunds);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [plan, setPlan] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/funds?facets=1").then(r => r.json()).then(x => setCategories(x.categories ?? [])).catch(() => {}); }, []);
  useEffect(() => {
    const term = search.trim();
    if (!term && !category && !plan) { setFunds(initialFunds); return; }
    const controller = new AbortController(); const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const params = new URLSearchParams({ limit: "100" });
        if (term) params.set("q", term);
        if (category) params.set("category", category);
        if (plan) params.set("plan", plan);
        const response = await fetch(`/api/funds?${params}`, { signal: controller.signal });
        const json = await response.json(); if (response.ok) setFunds(json.data as FundRow[]);
      } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setFunds([]); }
      finally { setBusy(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, category, plan, initialFunds]);
  const fmt = (d: string | null) => d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not available";
  return <section id="fund-explorer" className="rounded-xl border border-line bg-white shadow-card"><div className="flex flex-col justify-between gap-3 border-b border-line p-5 sm:flex-row sm:items-center"><div><h2 className="text-sm font-semibold">Fund Explorer</h2><p className="mt-1 text-xs text-muted">Browse scheme details and latest AMFI NAV.</p></div><div className="flex flex-wrap gap-2"><label className="flex items-center gap-2 rounded-lg border border-line px-3 py-2"><Search size={15} className="text-slate-400"/><input aria-label="Search fund schemes" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search scheme, AMC" className="w-36 text-xs outline-none placeholder:text-slate-400 sm:w-48" /></label><select aria-label="Filter category" value={category} onChange={e=>setCategory(e.target.value)} className="max-w-48 rounded-lg border border-line bg-white px-2 py-2 text-xs"><option value="">All categories</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select><select aria-label="Filter plan" value={plan} onChange={e=>setPlan(e.target.value)} className="rounded-lg border border-line bg-white px-2 py-2 text-xs"><option value="">All plans</option><option value="Direct">Direct</option><option value="Regular">Regular</option></select></div></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left"><thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Scheme / AMC</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Plan / option</th><th className="px-4 py-3">ISIN</th><th className="px-4 py-3 text-right">Latest NAV</th><th className="px-5 py-3 text-right">NAV date</th></tr></thead><tbody className="divide-y divide-line">{funds.slice(0,8).map(f => <tr key={f.scheme_code} className="hover:bg-slate-50/70"><td className="px-5 py-3.5"><p className="max-w-[330px] truncate text-xs font-medium">{f.scheme_name}</p><p className="mt-1 text-[10px] text-muted">{f.amc_name ?? "AMC unavailable"} · AMFI {f.scheme_code}</p></td><td className="px-4 py-3.5 text-xs text-slate-600">{f.category ?? "—"}</td><td className="px-4 py-3.5 text-xs text-slate-600">{f.scheme_type ?? "—"}</td><td className="px-4 py-3.5 text-xs text-slate-600">{[f.plan_type, f.option_type].filter(Boolean).join(" · ") || "—"}</td><td className="px-4 py-3.5 text-[10px] text-slate-600">{f.isin ?? "—"}</td><td className="px-4 py-3.5 text-right text-xs font-semibold">{f.nav == null ? "—" : `₹${Number(f.nav).toFixed(4)}`}</td><td className="px-5 py-3.5 text-right text-xs text-muted">{fmt(f.nav_date)}</td></tr>)}</tbody></table>{funds.length === 0 && <div className="grid min-h-40 place-items-center p-8 text-center"><div><Search size={20} className="mx-auto mb-2 text-slate-400"/><p className="text-xs font-semibold">{busy ? "Searching schemes…" : search || category || plan ? "No matching schemes" : "Fund data will appear here"}</p><p className="mt-1 max-w-sm text-[11px] text-muted">{search || category || plan ? "Change the search or filters." : "Connect Supabase, apply the migration, then run the AMFI sync. No sample values are displayed."}</p></div></div>}</div>
    <div className="flex justify-between border-t border-line px-5 py-3 text-[10px] text-muted"><span>Source: AMFI · latest published NAV per scheme</span><span>Updated: {fmt(updatedAt)}</span></div></section>;
}
