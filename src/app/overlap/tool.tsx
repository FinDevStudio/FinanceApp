"use client";
import { useEffect, useState } from "react";
import type { analyzePortfolio } from "@/lib/core/overlap";
import type { Choice } from "@/lib/overlap-choices";

type Analysis = ReturnType<typeof analyzePortfolio>;
type Suggestion = { id: string; name: string; overlapWithClosestFund: number; duplicatedExposureAfter: number; reducedExposure: number; newStocks: number; choice: Choice | null };

function useSearch(query: string) {
  const [found, setFound] = useState<Choice[]>([]);
  useEffect(() => {
    if (query.trim().length < 2) { setFound([]); return; }
    const stop = new AbortController();
    const wait = setTimeout(() => {
      fetch(`/api/overlap?search=${encodeURIComponent(query)}`, { signal: stop.signal }).then((r) => r.json()).then((d) => setFound(d.choices ?? [])).catch(() => undefined);
    }, 200);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [query]);
  return found;
}

function Results({ found, taken, onPick }: { found: Choice[]; taken: Choice[]; onPick: (choice: Choice) => void }) {
  if (!found.length) return null;
  return <ul className="panel max-h-72 overflow-auto">{found.map((c) => <li key={c.id}><button type="button" disabled={!c.available || taken.some((t) => t.id === c.id)} className="w-full p-2 text-left text-sm enabled:hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-50" onClick={() => onPick(c)}><span className="block">{c.parentName}</span><span className="block text-xs text-muted">{c.houseName} · {c.plan} · {c.option} · {c.category} · AMFI {c.code}{c.reportingDate ? ` · Reported ${c.reportingDate.slice(0, 7)}` : ""}{c.available ? " · Holdings available" : " · Holdings unavailable"}</span></button></li>)}</ul>;
}

export function OverlapTool({ initial }: { initial: Choice[] }) {
  const [selected, setSelected] = useState<Choice[]>(initial);
  const [query, setQuery] = useState("");
  const [swapQuery, setSwapQuery] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [alternative, setAlternative] = useState<Choice | null>(null);
  const results = useSearch(query);
  const swaps = useSearch(swapQuery);
  const [first, second] = selected;
  useEffect(() => {
    let live = true;
    setBusy(true); setError("");
    fetch(`/api/overlap?ids=${selected.map(f => encodeURIComponent(f.id)).join(",")}`).then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { if (live) { setAnalysis(d.result as Analysis); setSuggestions(d.recommendations ?? []); } }).catch(() => { if (live) setError("Could not compare these funds. Try again."); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [selected]);
  const add = (choice: Choice) => { if (!selected.some(s => s.id === choice.id) && selected.length < 8) setSelected([...selected, choice]); setQuery(""); };
  const replace = (old: Choice, next: Choice) => { setSelected(selected.map(s => s.id === old.id ? next : s)); setAlternative(null); setSwapQuery(""); };
  const top = analysis?.stocks.slice(0, 20) ?? [];
  const maxStock = Math.max(1, ...top.map(s => s.exposure));
  const maxSector = Math.max(1, ...(analysis?.sectors.slice(0, 8) ?? []).map(s => s.exposure));
  const pair = analysis?.pairwise.find(p => (p.a === first.id && p.b === second.id) || (p.a === second.id && p.b === first.id));
  return <div className="space-y-5">
    <section className="panel space-y-4 p-5">
      <div className="flex flex-wrap gap-2">{selected.map((s, i) => <span key={s.id} className="inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-2 text-sm"><i className={`h-2.5 w-2.5 rounded-full ${["bg-sky","bg-ember","bg-brand","bg-sun"][i % 4]}`} />{s.name}{s.reportingDate && <span className="text-xs text-muted">{new Date(`${s.reportingDate.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</span>}{s.sourceUrl?.startsWith("https://") && <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand underline">Source</a>}<button aria-label={`Remove ${s.name}`} className="text-muted" onClick={() => selected.length > 2 && setSelected(selected.filter(x => x.id !== s.id))}>×</button></span>)}</div>
      <div className="flex gap-2"><input className="field" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search and add another fund" aria-label="Search funds to add" /></div>
      <Results found={results} taken={selected} onPick={add} />
      <p className="text-xs text-muted">Choose an exact AMFI plan and option. Each option is mapped to its fund-house monthly holdings file, which may represent multiple scheme variants together. Select 2–8 variants. Each is treated as an equal share; this is not your personal allocation.</p>
    </section>
    {error && <p role="alert" className="panel p-5 text-sm">{error}</p>}
    {busy && <p className="text-sm text-muted">Comparing the latest available holdings…</p>}
    {analysis && <>
      <section className="panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-wide text-muted">Diversification score</p><p className="font-display text-6xl font-bold">{analysis.diversificationScore?.toFixed(0) ?? "—"}<span className="text-2xl">/100</span></p></div><div className="max-w-xl text-sm text-muted"><p>Across {selected.length} equally weighted funds, {analysis.duplicatedExposure.toFixed(1)}% of total equity exposure is duplicated beyond each stock’s largest single-fund contribution.</p><p className="mt-2">Score = 100 minus duplicated exposure as a share of equity exposure. Higher means less duplication; it does not measure investment quality or risk.</p></div></div>
        {analysis.identicalPairs.length > 0 && <p className="mt-4 rounded-lg bg-sun/30 p-3 text-sm">Some selected variants have effectively identical share holdings in this reporting month. They represent the same underlying portfolio for this analysis.</p>}
        {pair && <p className="mt-4 text-sm">Your first two funds have <b>{pair.percent.toFixed(1)}% stock overlap</b>. In simple terms, that much of their equity portfolio weights is represented by the same stocks, counted using the smaller weight for each shared stock. {pair.percent >= 25 ? "The shared positions are substantial, so owning both may add less stock diversification than expected." : pair.percent >= 10 ? "They share some companies while retaining distinct holdings." : "Their reported stock portfolios are relatively different."}</p>}
      </section>
      <section className="panel overflow-hidden"><h2 className="border-b border-line p-5 text-xl font-bold">Overlap matrix</h2><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr><th className="p-3 text-left">Fund</th>{selected.map(s => <th key={s.id} className="p-3 text-right">{s.name}</th>)}</tr></thead><tbody>{selected.map(a => <tr className="border-t border-line" key={a.id}><th className="p-3 text-left">{a.name}</th>{selected.map(b => <td key={b.id} className="p-3 text-right tabular-nums">{a.id === b.id ? "—" : `${(analysis.pairwise.find(p => (p.a === a.id && p.b === b.id) || (p.a === b.id && p.b === a.id))?.percent ?? 0).toFixed(1)}%`}</td>)}</tr>)}</tbody></table></div></section>
      {pair && <section className="panel overflow-hidden"><h2 className="border-b border-line p-5 text-xl font-bold">Shared and unique stocks: first two funds</h2><div className="grid gap-4 p-5 text-sm sm:grid-cols-2"><p>{pair.common.length} shared stocks · {pair.uniqueA.length} unique to {first.name}</p><p>{pair.uniqueB.length} unique to {second.name}</p></div><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead><tr className="border-t border-line text-muted"><th className="p-3 text-left">Stock</th><th className="p-3 text-right">{first.name}</th><th className="p-3 text-right">{second.name}</th><th className="p-3 text-right">Shared weight</th></tr></thead><tbody>{pair.common.slice(0, 15).map(c=><tr className="border-t border-line" key={c.isin}><td className="p-3">{c.name}<span className="block text-xs text-muted">{c.sector || "Sector not reported"}</span></td><td className="p-3 text-right">{c.a.toFixed(2)}%</td><td className="p-3 text-right">{c.b.toFixed(2)}%</td><td className="p-3 text-right font-semibold">{c.shared.toFixed(2)}%</td></tr>)}</tbody></table></div></section>}
      <section className="panel overflow-hidden"><h2 className="border-b border-line p-5 text-xl font-bold">Largest combined stock exposures</h2><p className="px-5 pt-3 text-xs text-muted">Average share weight across your equally weighted selection. Values show how much each stock contributes to the comparison.</p><div className="divide-y divide-line">{top.map(s => <div key={s.isin} className="grid gap-2 px-5 py-3 md:grid-cols-[1fr_2fr_5rem]"><div><b className="text-sm">{s.name}</b><p className="text-xs text-muted">{s.sector ?? "Sector not reported"} · {s.fundsHolding}/{selected.length} funds</p></div><div className="self-center"><span className="block h-2 rounded-full bg-sky" style={{ width: `${Math.min(100, s.exposure / maxStock * 100)}%` }} /></div><b className="text-right text-sm">{s.exposure.toFixed(2)}%</b></div>)}</div></section>
      <div className="grid gap-5 md:grid-cols-2"><section className="panel p-5"><h2 className="text-xl font-bold">Sector exposure</h2><div className="mt-4 space-y-3">{analysis.sectors.slice(0, 8).map(s => <div key={s.sector}><div className="flex justify-between text-sm"><span>{s.sector}</span><b>{s.exposure.toFixed(1)}%</b></div><span className="mt-1 block h-2 rounded-full bg-ember" style={{ width: `${Math.min(100,s.exposure/maxSector*100)}%` }} /></div>)}</div></section><section className="panel p-5"><h2 className="text-xl font-bold">Portfolio notes</h2><p className="mt-3 text-sm text-muted">Top five stocks account for {analysis.equityExposure ? (analysis.concentration / selected.length).toFixed(1) : "0.0"}% of the average fund equity sleeve. The holdings file does not report market-cap classifications, so this comparison cannot reliably quantify large, mid or small-cap diversification.</p><p className="mt-3 text-sm text-muted">Sector tags come from fund disclosures; unclassified holdings are grouped separately.</p></section></div>
      <section className="panel p-5"><h2 className="text-xl font-bold">What if I replace a fund?</h2><p className="mt-2 text-sm text-muted">Choose a replacement from the available portfolios and compare the updated matrix and exposures. The selected portfolio view updates immediately after selection.</p><div className="mt-3 flex flex-wrap gap-2">{selected.map(s => <button key={s.id} className="rounded-full border border-line px-3 py-2 text-sm" onClick={() => setAlternative(s)}>Replace {s.name}</button>)}</div>{alternative && <div className="mt-3 space-y-2"><div className="flex flex-wrap gap-2"><input aria-label="Search for a replacement fund" className="field flex-1" placeholder={`Replace ${alternative.parentName} with…`} value={swapQuery} onChange={e => setSwapQuery(e.target.value)} /><button type="button" className="text-sm text-muted" onClick={() => { setAlternative(null); setSwapQuery(""); }}>Cancel</button></div><Results found={swaps} taken={selected} onPick={(c) => replace(alternative, c)} /></div>}</section>
      <section className="panel p-5"><h2 className="text-xl font-bold">Research alternatives with lower duplication</h2><p className="mt-2 text-sm text-muted">Suggestions retain a broadly similar reported equity weight (within 20 percentage points) and reduce duplicated exposure in a what-if replacement. Category, investment strategy and market-cap data are not present in this holdings feed, so check those details before comparing funds.</p>{suggestions.length ? <div className="mt-4 divide-y divide-line">{suggestions.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><b className="text-sm">{s.name}</b><p className="text-xs text-muted">Adds {s.newStocks} stocks not currently held · reduces duplicated exposure by {s.reducedExposure.toFixed(2)} percentage points</p></div><button className="rounded-full border border-line px-3 py-2 text-sm" onClick={()=>{ const old=selected.find(f=>f.id===alternative?.id) ?? selected[0]; if(old && s.choice) replace(old,s.choice); }}>Compare replacement</button></div>)}</div> : <p className="mt-3 text-sm text-muted">No available alternative in this reporting month reduced duplicated exposure while retaining a similar equity weight.</p>}<p className="mt-3 text-xs text-muted">These are research ideas based only on disclosed holdings. They are not personalized advice or an instruction to sell or switch.</p></section>
      <p className="text-xs text-muted">Selected fund reporting dates appear beside each fund above. Stock overlap uses ISIN and positive equity weights only; debt, cash, gold and other assets are excluded from stock overlap. Negative cash/payable entries are not treated as stock exposure. The holdings are sourced from each fund house’s disclosure file. This is an educational comparison, not financial advice.</p>
    </>}
  </div>;
}
