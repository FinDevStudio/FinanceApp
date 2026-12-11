"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { day, money } from "@/lib/format";

type Scheme = { isin: string; originalSchemeName: string; status: string; scheme: { name: string; amc?: string | null; plan?: string | null; option?: string | null } | null };
type Held = { isin: string; folio: string | null; units: number; nav: number; navDate: string; value: number; cost: number | null; name: string; amc: string | null; code: string | null; category: string | null; xirrPercent: number | null };
type Totals = { value: number; cost: number | null; gain: number | null; returnPercent: number | null; xirrPercent: number | null };
type Upload = { id: string; created_at: string; completed_at: string | null; provider: string | null; statement_date: string | null; processing_status: string; reconciliation_status: string | null; report: { pageCount?: number; metadata?: { statementDate?: string | null; statementDateCandidates?: string[]; transactions?: { status: string; reason: string }; balances?: { status: string; reason: string } }; schemes?: Scheme[]; holdings?: Held[]; totals?: Totals | null; warnings?: string[] } };

const percent = (n: number | null | undefined) => (n == null ? "Not in statement" : `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`);

function split(held: Held[], by: (h: Held) => string) {
  const totals = new Map<string, number>();
  for (const h of held) totals.set(by(h), (totals.get(by(h)) ?? 0) + h.value);
  const all = held.reduce((s, h) => s + h.value, 0) || 1;
  return [...totals].map(([name, value]) => ({ name, value, share: (value / all) * 100 })).sort((a, b) => b.value - a.value);
}

function Bars({ title, rows }: { title: string; rows: ReturnType<typeof split> }) {
  return <div className="panel p-5"><h2 className="text-lg font-bold">{title}</h2><ul className="mt-3 space-y-3">{rows.map((r) => <li key={r.name}><p className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{r.name}</span><b className="tabular-nums">{r.share.toFixed(1)}%</b></p><span className="mt-1 block h-2 rounded-full bg-sun" style={{ width: `${r.share}%` }} /><p className="text-xs text-muted">{money(r.value, 0)}</p></li>)}</ul></div>;
}

export function MyCasPortfolio() {
  const [uploads, setUploads] = useState<Upload[]>([]), [selectedId, setSelectedId] = useState("");
  const [file, setFile] = useState<File | null>(null), [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(0), [message, setMessage] = useState(""), [error, setError] = useState("");
  const [loading, setLoading] = useState(true), input = useRef<HTMLInputElement>(null), visitStarted = useRef(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/cas", { cache: "no-store" }), d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const rows = (d.uploads ?? []) as Upload[];
      setUploads(rows); setSelectedId(current => rows.some(x => x.id === current) ? current : rows[0]?.id ?? ""); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load your statements."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (visitStarted.current) return;
    visitStarted.current = true;
    // A page visit is intentionally a fresh CAS session. Deleting the private
    // report cascades to identities/holdings/transactions; no PDF is stored.
    fetch("/api/cas?clear=visit", { method: "DELETE", cache: "no-store" })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(r.status === 401 ? "Sign in to upload your statement." : d.error ?? "Could not start a fresh CAS session."); return d; })
      .then(() => { setUploads([]); setSelectedId(""); setError(""); })
      .catch(e => { setError(e instanceof Error ? e.message : "Could not start a fresh CAS session."); })
      .finally(() => setLoading(false));
  }, []);
  const selected = uploads.find(x => x.id === selectedId) ?? null;
  const schemes = selected?.report.schemes ?? [];
  const held = [...(selected?.report.holdings ?? [])].sort((a, b) => b.value - a.value);
  const totals = selected?.report.totals ?? null;
  const unmatched = schemes.filter(s => s.status !== "matched");
  const codes = useMemo(() => [...new Set((selected?.report.holdings ?? []).slice().sort((a, b) => b.value - a.value).map(h => h.code).filter(Boolean))].slice(0, 8), [selected]);

  async function upload() {
    if (!file || busy) return;
    setBusy(true); setProgress(0); setMessage(""); setError("");
    const form = new FormData(); form.append("file", file); form.append("password", password);
    const request = new XMLHttpRequest();
    request.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(event.loaded / event.total * 100)); };
    request.onload = () => {
      let data: any = {}; try { data = JSON.parse(request.responseText); } catch { /* handled below */ }
      if (request.status >= 200 && request.status < 300) { setMessage("Statement processed."); if (data.upload?.id) setSelectedId(data.upload.id); setFile(null); setPassword(""); if (input.current) input.current.value = ""; void load(); }
      else setError(data.error ?? "The statement could not be processed.");
      setBusy(false);
    };
    request.onerror = () => { setError("Upload failed. Check your connection and retry."); setBusy(false); };
    request.open("POST", "/api/cas"); request.send(form);
  }
  async function remove(id: string) {
    if (!window.confirm("Delete this statement report and all derived data?")) return;
    const r = await fetch(`/api/cas?id=${encodeURIComponent(id)}`, { method: "DELETE" }), d = await r.json();
    if (!r.ok) setError(d.error ?? "Could not delete the statement.");
    else { setUploads(v => v.filter(x => x.id !== id)); setSelectedId(v => v === id ? "" : v); setMessage("Statement and its derived data deleted."); }
  }
  return <div className="space-y-5">
    {error && <p role="alert" className="panel border-ember/40 p-4 text-sm">{error}{/sign in/i.test(error) && <> <Link className="font-semibold text-brand underline" href="/login?next=/overlap/my-portfolio">Sign in</Link></>}</p>}
    {message && <p role="status" className="panel p-4 text-sm">{message}</p>}

    {selected && totals && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {([["Value", money(totals.value, 0)], ["Invested", totals.cost == null ? "Not in statement" : money(totals.cost, 0)], ["Gain or loss", totals.gain == null ? "Not in statement" : `${totals.gain < 0 ? "−" : "+"}${money(Math.abs(totals.gain), 0)}`], ["Return", percent(totals.returnPercent)], ["XIRR, a year", percent(totals.xirrPercent)]] as const).map(([label, value]) => <article key={label} className="panel p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 font-display text-xl font-bold tabular-nums">{value}</p></article>)}
      </section>
      <p className="text-xs text-muted">Values are as on {selected.statement_date ? day(selected.statement_date) : "the statement date"}, using the NAV printed in your statement.</p>
      <div className="grid gap-4 md:grid-cols-2"><Bars title="By fund house" rows={split(held, h => h.amc ?? "Not matched")} /><Bars title="By category" rows={split(held, h => h.category ?? "Not matched")} /></div>
      <section className="panel overflow-hidden">
        <h2 className="border-b border-line p-5 text-xl font-bold">Your funds</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead><tr className="text-xs text-muted"><th className="p-3 text-left">Fund</th><th className="p-3 text-right">Units</th><th className="p-3 text-right">NAV</th><th className="p-3 text-right">Value</th><th className="p-3 text-right">Invested</th><th className="p-3 text-right">XIRR</th></tr></thead>
          <tbody>{held.map((h, i) => <tr key={`${h.isin}-${i}`} className="border-t border-line"><td className="p-3">{h.code ? <Link className="font-semibold text-brand" href={`/funds/${h.code}`}>{h.name}</Link> : <b>{h.name}</b>}<span className="block text-xs text-muted">{h.folio ? `Folio ${h.folio} · ` : ""}{h.isin}</span></td><td className="p-3 text-right tabular-nums">{h.units.toFixed(3)}</td><td className="p-3 text-right tabular-nums">{money(h.nav)}</td><td className="p-3 text-right font-semibold tabular-nums">{money(h.value, 0)}</td><td className="p-3 text-right tabular-nums">{h.cost == null ? "–" : money(h.cost, 0)}</td><td className="p-3 text-right tabular-nums">{h.xirrPercent == null ? "–" : percent(h.xirrPercent)}</td></tr>)}</tbody></table></div>
      </section>
    </>}

    {selected && codes.length >= 2 && <section className="panel p-5"><h2 className="text-xl font-bold">Overlap between your funds</h2><p className="mt-1 text-sm text-muted">Compares your {codes.length} largest matched funds, each counted equally. Funds without a holdings report are skipped.</p><Link className="btn-primary mt-3 inline-block" href={`/overlap?codes=${codes.join(",")}`}>See the overlap</Link></section>}

    {selected && <section className="panel p-5">
      <h2 className="text-lg font-bold">Read from this statement</h2>
      <p className="mt-1 text-sm text-muted">{selected.provider ?? "Provider not identified"} · {schemes.length} schemes found, {schemes.length - unmatched.length} matched to AMFI · uploaded {day(selected.created_at)}</p>
      {selected.report.warnings?.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{selected.report.warnings.map(w => <li key={w}>{w}</li>)}</ul> : null}
      {unmatched.length > 0 && <p className="mt-2 text-xs text-muted">Not matched: {unmatched.map(s => s.isin).join(", ")}</p>}
      <button className="mt-3 text-sm text-muted underline" onClick={() => void remove(selected.id)}>Delete this statement now</button>
    </section>}

    <section className="panel p-5 sm:p-6">
      <UploadForm file={file} setFile={setFile} password={password} setPassword={setPassword} input={input} upload={upload} busy={busy || loading} progress={progress}/>
      <p className="mt-4 text-xs text-muted">Reports are cleared each time this page is opened, so upload again on your next visit. Use a detailed statement from your first investment to get XIRR.</p>
    </section>
    <p className="text-xs text-muted">This shows what your statement says. It is not advice. Check figures against your statement before relying on them.</p>
  </div>;
}

function UploadForm({ file, setFile, password, setPassword, input, upload, busy, progress }: { file: File | null; setFile: (v: File | null) => void; password: string; setPassword: (v: string) => void; input: React.RefObject<HTMLInputElement | null>; upload: () => void; busy: boolean; progress: number }) {
  return <div className="space-y-4"><div><h3 className="font-bold">Upload CAMS or KFintech CAS</h3><p className="mt-1 text-sm text-muted">PDF is processed in memory and discarded. The password is not saved or logged. Limit: 20 MB and 500 pages.</p></div><label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)setFile(f);}} className="block cursor-pointer rounded-xl border-2 border-dashed border-line bg-canvas p-5 text-center"><span className="block text-sm font-semibold">{file?.name ?? "Choose or drop a PDF"}</span><span className="mt-1 block text-xs text-muted">PDF only · max 20 MB</span><input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={e=>setFile(e.target.files?.[0]??null)}/></label><label className="block text-sm font-semibold">PDF password (if protected)<input className="field mt-1.5 font-normal" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><p className="text-xs text-muted">Image-only scanned pages require OCR and will be flagged rather than marked as parsed.</p><button className="btn-primary" onClick={upload} disabled={!file||busy}>{busy?`Processing ${progress}%…`:"Upload and inspect"}</button></div>;
}
