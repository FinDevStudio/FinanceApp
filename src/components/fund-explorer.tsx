"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { day } from "@/lib/format";
import type { Fund } from "@/lib/funds";

const PAGE = 25;

export function FundExplorer({ initialFunds, updatedAt }: { initialFunds: Fund[]; updatedAt: string | null }) {
  const [funds, setFunds] = useState<Fund[]>(initialFunds);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [plan, setPlan] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [categories, setCategories] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");

  useEffect(() => {
    fetch("/api/funds?facets=1").then((r) => r.json()).then((x) => setCategories(x.categories ?? [])).catch(() => {});
  }, []);

  useEffect(() => { setLimit(PAGE); }, [search, category, plan]);

  useEffect(() => {
    const term = search.trim();
    if (!term && !category && !plan && limit === PAGE) { setFunds(initialFunds); setStatus("idle"); return; }
    const controller = new AbortController();
    setStatus("busy");
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: String(limit) });
        if (term) params.set("q", term);
        if (category) params.set("category", category);
        if (plan) params.set("plan", plan);
        const response = await fetch(`/api/funds?${params}`, { signal: controller.signal });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error);
        setFunds(json.data);
        setStatus("idle");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, category, plan, limit, initialFunds]);

  return (
    <section className="panel overflow-hidden">
      <div className="grid gap-3 border-b border-line p-4 md:grid-cols-[1fr_16rem_10rem]">
        <label className="field flex items-center gap-2 focus-within:border-brand">
          <Search size={17} className="text-muted" />
          <input aria-label="Search funds" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Fund, fund house or ISIN" className="w-full bg-transparent outline-none" />
        </label>
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="field">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} className="field">
          <option value="">All plans</option>
          <option value="Direct">Direct</option>
          <option value="Regular">Regular</option>
        </select>
      </div>
      <p role="status" className="px-5 pt-3 text-xs text-muted">
        {status === "busy" ? "Searching…" : status === "failed" ? "Search failed. Check your connection and try again." : `Showing ${funds.length}. Prices up to ${day(updatedAt)}.`}
      </p>
      <ul className="divide-y divide-line">
        {funds.map((f) => (
          <li key={f.scheme_code}>
            <Link href={`/funds/${f.scheme_code}`} className="grid gap-2 px-5 py-4 transition-colors hover:bg-canvas md:grid-cols-[1fr_16rem_9rem] md:items-center">
            <div className="min-w-0">
              <p className="font-semibold">{f.scheme_name}</p>
              <p className="text-xs text-muted">{f.amc_name ?? "Fund house not stated"}, code {f.scheme_code}{f.isin ? `, ${f.isin}` : ""}</p>
            </div>
            <div className="text-sm">
              <p>{f.category ?? "Category not stated"}</p>
              <p className="text-xs text-muted">{[f.plan_type, f.option_type].filter(Boolean).join(", ") || "Plan not stated"}</p>
            </div>
            <div className="md:text-right">
              <p className="font-display text-xl font-bold tabular-nums">{f.nav == null ? "No price" : `₹${Number(f.nav).toFixed(2)}`}</p>
              <p className="text-xs text-muted">{day(f.nav_date)}</p>
            </div>
            </Link>
          </li>
        ))}
      </ul>
      {funds.length === 0 && status === "idle" && (
        <p className="p-12 text-center text-sm text-muted">{search || category || plan ? "No funds match. Clear a filter or try a shorter name." : "No fund data yet. Run the price import to fill this list."}</p>
      )}
      {funds.length >= limit && limit < 500 && (
        <div className="border-t border-line p-4 text-center">
          <button onClick={() => setLimit((n) => Math.min(500, n + PAGE))} className="btn-primary">Show more funds</button>
        </div>
      )}
    </section>
  );
}
