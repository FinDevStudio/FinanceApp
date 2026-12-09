"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

type Scheme = { isin: string; originalSchemeName: string; status: string; scheme: { name: string; amc?: string | null; plan?: string | null; option?: string | null } | null };
type Upload = { id: string; created_at: string; completed_at: string | null; provider: string | null; statement_date: string | null; processing_status: string; reconciliation_status: string | null; report: { pageCount?: number; metadata?: { statementDate?: string | null; statementDateCandidates?: string[]; transactions?: { status: string; reason: string }; balances?: { status: string; reason: string } }; schemes?: Scheme[]; warnings?: string[] } };

const unavailable = "Not available from this statement yet";
const sections = ["Overview", "Allocation", "Funds", "Overlap & exposure", "Performance", "Transactions", "Data quality"];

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
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error ?? "Could not start a fresh CAS session."); return d; })
      .then(() => { setUploads([]); setSelectedId(""); setMessage("Fresh session ready. Upload your CAS and enter its password again."); setError(""); })
      .catch(e => { setError(e instanceof Error ? e.message : "Could not start a fresh CAS session."); })
      .finally(() => setLoading(false));
  }, []);
  const selected = uploads.find(x => x.id === selectedId) ?? null;
  const schemes = selected?.report.schemes ?? [];
  const matched = schemes.filter(s => s.status === "matched");
  const unmatched = schemes.filter(s => s.status !== "matched");
  const amcs = new Set(matched.map(s => s.scheme?.amc).filter(Boolean));
  const statementsDate = selected?.report.metadata?.statementDate ?? selected?.statement_date ?? null;
  const alerts = useMemo(() => {
    const out: { level: string; title: string; body: string }[] = [];
    if (unmatched.length) out.push({ level: "Review", title: `${unmatched.length} scheme identity needs review`, body: "These ISINs did not produce a unique AMFI scheme match." });
    if (schemes.length) out.push({ level: "Data gap", title: "Balances and transactions were not extracted", body: "Portfolio value, invested amount, returns, XIRR and SIP details cannot be calculated from the parsed fields." });
    if (selected?.report.warnings?.some(w => /stale|old|date/i.test(w))) out.push({ level: "Date", title: "Check statement and disclosure dates", body: selected.report.warnings.find(w => /stale|old|date/i.test(w))! });
    return out;
  }, [schemes, unmatched.length, selected]);

  async function upload() {
    if (!file || busy) return;
    setBusy(true); setProgress(0); setMessage(""); setError("");
    const form = new FormData(); form.append("file", file); form.append("password", password);
    const request = new XMLHttpRequest();
    request.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(event.loaded / event.total * 100)); };
    request.onload = () => {
      let data: any = {}; try { data = JSON.parse(request.responseText); } catch { /* handled below */ }
      if (request.status >= 200 && request.status < 300) { setMessage("Statement processed. Its detected scheme identities are shown in the dashboard below."); if (data.upload?.id) setSelectedId(data.upload.id); setFile(null); setPassword(""); if (input.current) input.current.value = ""; void load(); }
      else setError(data.error ? `${data.error}${data.code ? ` (${data.code})` : ""}` : "The statement could not be processed.");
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
  const sectionsNav = <nav aria-label="Portfolio sections" className="flex gap-2 overflow-x-auto pb-1">{sections.map((s, i) => <a key={s} href={`#cas-${i}`} className="shrink-0 rounded-full border border-line bg-surface px-3 py-2 text-xs font-semibold hover:border-brand hover:text-brand">{s}</a>)}</nav>;
  const emptyPanel = (title: string, reason: string) => <div className="rounded-xl border border-dashed border-line bg-canvas p-5"><b className="text-sm">{title}</b><p className="mt-1 text-sm text-muted">{reason}</p></div>;

  return <div className="space-y-5">
    <section id="cas-0" className="panel overflow-hidden">
      <div className="bg-night p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-[.16em] text-white/60">Personal portfolio</p><h2 className="mt-2 text-2xl font-bold sm:text-3xl">Your CAS dashboard</h2><p className="mt-2 max-w-2xl text-sm text-white/70">Review the statement selected for analysis. Figures only appear when they can be calculated from validated statement data.</p></div>
          <label className="min-w-56 text-xs font-semibold text-white/70">Statement snapshot<select className="field mt-1 bg-white text-night" value={selectedId} onChange={e => setSelectedId(e.target.value)} disabled={!uploads.length}><option value="">{loading ? "Loading statements…" : uploads.length ? "Choose a statement" : "No statements uploaded"}</option>{uploads.map(u => <option key={u.id} value={u.id}>{u.provider ?? "CAS"} · {u.statement_date ?? new Date(u.created_at).toLocaleDateString("en-IN")} · {u.processing_status.replaceAll("_", " ")}</option>)}</select></label>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/70"><span>{selected ? `${selected.provider ?? "Provider not identified"} statement` : "No statement selected"}</span><span>Statement date: {statementsDate ?? "Not extracted"}</span><span>Uploaded: {selected ? new Date(selected.created_at).toLocaleDateString("en-IN") : "—"}</span><span>{schemes.length} detected scheme identities</span></div>
      </div>
      <div className="p-4 sm:p-6">
        {sectionsNav}
        {error && <p role="alert" className="mt-4 rounded-xl border border-magenta/30 bg-magenta/10 p-3 text-sm">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-cyan/15 p-3 text-sm">{message}</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[["Portfolio value", unavailable], ["Invested amount", unavailable], ["Unrealized gain / loss", unavailable], ["Absolute return", unavailable], ["XIRR", unavailable], ["Schemes detected", String(schemes.length)], ["AMCs identified", String(amcs.size)], ["Statement date", statementsDate ?? "Not extracted"]].map(([label,value]) => <article key={label} className="rounded-xl border border-line p-4"><p className="text-xs font-medium text-muted">{label}</p><p className={`mt-2 font-display text-lg font-bold ${value === unavailable ? "text-muted" : "tabular-nums"}`}>{value}</p></article>)}
        </div>
        {!selected && <div className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">{loading ? "Loading your private statement history…" : <>Upload a CAMS or KFintech statement to start. <Link className="font-semibold text-brand underline" href="/login">Sign in</Link> if your saved statements are not appearing.</>}</div>}
        {selected && <p className="mt-4 rounded-xl border border-marigold/40 bg-marigold/10 p-3 text-sm"><b>Portfolio values are unavailable.</b> This statement has scheme identity data only; no unit balances, transaction ledger, or statement valuation was validated.</p>}
      </div>
    </section>

    <section id="cas-1" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Allocation" title="How your portfolio is allocated" detail="Charts are shown when the selected statement contains validated market values and scheme classifications."/><div className="mt-4 grid gap-3 md:grid-cols-2">{emptyPanel("Asset class · equity, debt and hybrid", "Requires validated scheme balances and AMFI asset classifications.")}{emptyPanel("Fund and AMC allocation", "Requires a market value for each folio and scheme.")}{emptyPanel("Plan and option · direct / regular · growth / IDCW", "Scheme identities may be available below; allocation amounts require balances.")}{emptyPanel("Stock and sector allocation", "Requires matched schemes, comparable holdings disclosures and market values.")}</div></section>

    <section id="cas-2" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Fund analysis" title="Funds detected in this statement" detail="Identity matches are listed here. Each folio remains a separate position once folio and balance extraction is available."/>
      {!schemes.length ? emptyPanel("No scheme identities yet", "Upload a statement with a readable text layer. Scanned pages are not treated as successfully parsed.") : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b border-line text-xs text-muted"><th className="py-3 pr-4">Scheme</th><th className="py-3 pr-4">AMC</th><th className="py-3 pr-4">Plan / option</th><th className="py-3 pr-4">ISIN</th><th className="py-3 pr-4">Match</th><th className="py-3">Value / return</th></tr></thead><tbody>{schemes.map((s,i)=><tr key={`${s.isin}-${i}`} className="border-b border-line"><td className="py-3 pr-4 font-semibold">{s.scheme?.name ?? s.originalSchemeName}</td><td className="py-3 pr-4">{s.scheme?.amc ?? "Not extracted"}</td><td className="py-3 pr-4">{[s.scheme?.plan,s.scheme?.option].filter(Boolean).join(" · ") || "Not resolved"}</td><td className="py-3 pr-4 font-mono text-xs">{s.isin}</td><td className="py-3 pr-4"><span className={`rounded-full px-2 py-1 text-xs ${s.status === "matched" ? "bg-cyan/20" : "bg-marigold/25"}`}>{s.status === "matched" ? "Exact AMFI match" : "Review required"}</span></td><td className="py-3 text-muted">Balances unavailable</td></tr>)}</tbody></table></div>}
    </section>

    <section id="cas-3" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Overlap & exposure" title="Underlying stock overlap" detail="The existing holdings engine can analyze selected schemes, but personal weighting requires the actual market value of each holding."/><div className="mt-4 grid gap-3 md:grid-cols-2">{emptyPanel("Pairwise overlap and common stocks", "Not calculated: statement market values and comparable scheme holdings are not both available.")}{emptyPanel("Top stock exposure and treemap", "Not calculated: no personal equity weights are available.")}{emptyPanel("Sector concentration", "Not calculated: missing validated portfolio weights or holdings disclosures.")}{emptyPanel("Diversification benefit", "Not scored: missing coverage cannot be treated as zero overlap or low risk.")}</div><Link className="mt-4 inline-flex text-sm font-semibold text-brand underline" href="/overlap">Open the existing fund overlap research tool</Link></section>

    <section id="cas-4" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Performance" title="Historical growth and fund performance" detail="Statement-date value, latest NAV value and reconstructed history are separate measures."/><div className="mt-4 grid gap-3 md:grid-cols-2">{emptyPanel("Portfolio value over time", "Requires dated units or transactions. Today’s units will not be applied to historical NAVs.")}{emptyPanel("XIRR, drawdown and benchmark comparison", "Requires dated external cash flows, a terminal valuation date and reliable benchmark mapping.")}</div><p className="mt-3 text-xs text-muted">Historical analysis, where available, will be labelled actual or reconstructed. Future simulations are hypothetical and are not predictions.</p></section>

    <section id="cas-5" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Activity" title="Transactions and SIP analysis" detail="Transaction descriptions, units, amounts and dates are not currently extracted from CAS PDFs."/><div className="mt-4 grid gap-3 md:grid-cols-2">{emptyPanel("Transaction history", "No transaction rows were validated, so purchases, redemptions and switches are unavailable.")}{emptyPanel("SIP contributions and active SIPs", "Recurring purchases are not assumed to be active SIPs without reliable mandate data.")}</div></section>

    <section id="cas-6" className="panel p-5 sm:p-6"><SectionHeading eyebrow="Review" title="Insights and data quality" detail="Alerts below use only evidence available in this statement report."/>
      {alerts.length ? <ul className="mt-4 space-y-3">{alerts.map((a,i)=><li key={i} className="rounded-xl border border-line p-4"><div className="flex flex-wrap items-center justify-between gap-2"><b>{a.title}</b><span className="rounded-full bg-marigold/20 px-2 py-1 text-xs">{a.level}</span></div><p className="mt-1 text-sm text-muted">{a.body}</p><p className="mt-2 text-xs text-muted">Source: selected CAS processing report · {statementsDate ?? "statement date unavailable"}</p></li>)}</ul> : emptyPanel("No report-based alerts", "Upload a statement to check scheme identity matches and parser warnings.")}
      <div className="mt-4 rounded-xl bg-canvas p-4"><h3 className="font-semibold">Data currently available</h3><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><DataPoint label="Statement provider" value={selected?.provider ?? "Not identified"}/><DataPoint label="Statement date" value={statementsDate ?? "Not extracted"}/><DataPoint label="Detected scheme identities" value={String(schemes.length)}/><DataPoint label="Exact AMFI matches" value={String(matched.length)}/><DataPoint label="NAV valuation date" value="Unavailable"/><DataPoint label="Holdings disclosure date" value="Unavailable"/></dl></div>
    </section>

    <section className="panel p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-muted">Private session</p><h2 className="mt-1 text-xl font-bold">Upload your statement</h2><p className="mt-1 max-w-2xl text-sm text-muted">For privacy, saved CAS reports and derived rows are cleared whenever this page is opened. Upload the PDF and re-enter its password for each visit. No upload history is retained.</p></div></div>
      <div className="mt-4"><UploadForm file={file} setFile={setFile} password={password} setPassword={setPassword} input={input} upload={upload} busy={busy} progress={progress}/></div>
      {uploads.length > 0 && <div className="mt-5 border-t border-line pt-4"><h3 className="font-semibold">This visit’s statement</h3>{uploads.map(u=><div key={u.id} className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-3 text-sm"><span>{u.provider ?? "Provider not identified"} · {u.processing_status.replaceAll("_", " ")} · {u.report.schemes?.length ?? 0} detected schemes</span><button className="text-muted underline" onClick={()=>void remove(u.id)}>Delete now</button></div>)}</div>}
    </section>
    <p className="text-xs text-muted">Portfolio health and overlap are not scored when source data is incomplete. These tools explain available data; they do not predict returns or provide personalized suitability advice.</p>
  </div>;
}

function SectionHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail: string }) { return <div><p className="text-xs font-bold uppercase tracking-widest text-muted">{eyebrow}</p><h2 className="mt-1 text-xl font-bold">{title}</h2><p className="mt-1 max-w-3xl text-sm text-muted">{detail}</p></div>; }
function DataPoint({ label, value }: { label: string; value: string }) { return <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-medium">{value}</dd></div>; }
function UploadForm({ file, setFile, password, setPassword, input, upload, busy, progress }: { file: File | null; setFile: (v: File | null) => void; password: string; setPassword: (v: string) => void; input: React.RefObject<HTMLInputElement | null>; upload: () => void; busy: boolean; progress: number }) {
  return <div className="space-y-4"><div><h3 className="font-bold">Upload CAMS or KFintech CAS</h3><p className="mt-1 text-sm text-muted">PDF is processed in memory and discarded. The password is not saved or logged. Limit: 20 MB and 500 pages.</p></div><label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)setFile(f);}} className="block cursor-pointer rounded-xl border-2 border-dashed border-line bg-canvas p-5 text-center"><span className="block text-sm font-semibold">{file?.name ?? "Choose or drop a PDF"}</span><span className="mt-1 block text-xs text-muted">PDF only · max 20 MB</span><input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={e=>setFile(e.target.files?.[0]??null)}/></label><label className="block text-sm font-semibold">PDF password (if protected)<input className="field mt-1.5 font-normal" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><p className="text-xs text-muted">Image-only scanned pages require OCR and will be flagged rather than marked as parsed.</p><button className="btn-primary" onClick={upload} disabled={!file||busy}>{busy?`Processing ${progress}%…`:"Upload and inspect"}</button></div>;
}
