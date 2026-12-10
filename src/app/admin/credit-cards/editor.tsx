"use client";
import { useCallback, useEffect, useState } from "react";

type Card = Record<string, unknown> & { id: string; card_key: string; name: string; issuer: string; fees: unknown[]; rewards: unknown[]; benefits: unknown[]; exclusions: unknown[]; sources: unknown[]; eligibility: unknown; lounge: unknown; changes: unknown[] };
const fields = ["name", "issuer", "network", "tier", "availability", "official_url", "image_url", "description", "verification_status", "last_verified_at"] as const;
const arrays = ["fees", "rewards", "benefits", "exclusions", "sources"] as const;

export function CreditCardAdminEditor() {
  const [cards, setCards] = useState<Card[]>([]);
  const [id, setId] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [json, setJson] = useState<Record<string, string>>({});
  const [published, setPublished] = useState(false);
  const [featured, setFeatured] = useState(false);
  const [popular, setPopular] = useState(false);
  const [eligibility, setEligibility] = useState("{}");
  const [lounge, setLounge] = useState("{}");
  const [message, setMessage] = useState("Loading credit card records…");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (selected = id) => {
    const res = await fetch("/api/admin/credit-cards", { cache: "no-store" });
    const body = await res.json();
    if (!res.ok) { setMessage(body.error || "Could not load card records."); return; }
    const rows = body.cards as Card[];
    setCards(rows);
    const card = rows.find((x) => x.id === selected) ?? rows[0];
    if (card) select(card);
    setMessage(`${rows.length} records loaded.`);
  }, [id]);

  function select(card: Card) {
    setId(card.id); setForm(Object.fromEntries(fields.map((key) => [key, String(card[key] ?? "")])));
    setPublished(Boolean(card.is_published));
    setFeatured(Boolean(card.is_featured)); setPopular(Boolean(card.is_popular));
    setJson(Object.fromEntries(arrays.map((key) => [key, JSON.stringify(key === "sources" ? [] : card[key] ?? [], null, 2)])));
    setEligibility(JSON.stringify(card.eligibility ?? {}, null, 2)); setLounge(JSON.stringify(card.lounge ?? {}, null, 2));
  }
  useEffect(() => { void load(""); }, []); // initial load only

  async function create() {
    const name = prompt("Card name?"); if (!name?.trim()) return;
    const issuer = prompt("Issuing bank?"); if (!issuer?.trim()) return;
    const slug = prompt("URL slug (lowercase, hyphens)?", name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""));
    if (!slug) return;
    const res = await fetch("/api/admin/credit-cards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ card_key: slug, name, issuer }) });
    const body = await res.json(); if (!res.ok) { setMessage(body.error); return; }
    await load(body.card.id);
  }

  async function save() {
    setBusy(true); setMessage("");
    try {
      const body: Record<string, unknown> = { id, ...form, is_published: published, is_featured: featured, is_popular: popular, last_verified_at: form.last_verified_at || null };
      for (const key of arrays) body[key] = JSON.parse(json[key] || "[]");
      body.eligibility = JSON.parse(eligibility || "{}"); body.lounge = JSON.parse(lounge || "{}");
      const res = await fetch("/api/admin/credit-cards", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await res.json();
      if (!res.ok) { setMessage(result.error || "Save failed."); return; }
      setMessage("Saved. Reloading records…"); await load(id);
    } catch (error) { setMessage(error instanceof SyntaxError ? "One of the JSON fields is invalid. Fix it and save again." : "Could not save card details."); }
    finally { setBusy(false); }
  }

  const current = cards.find((card) => card.id === id);
  return <section className="space-y-5">
    <div className="panel flex flex-wrap items-center gap-3 p-4"><label className="min-w-64 flex-1 text-sm font-semibold">Card record<select value={id} onChange={(e) => { const card = cards.find((x) => x.id === e.target.value); if (card) select(card); }} className="field mt-1"><option value="">Select a card</option>{cards.map((card) => <option key={card.id} value={card.id}>{card.issuer} — {card.name} {card.is_published ? "(published)" : "(draft)"}</option>)}</select></label><button className="btn border border-line" type="button" onClick={create}>Add draft card</button></div>
    {current && <>
      <div className="panel grid gap-4 p-5 md:grid-cols-2">{fields.map((key) => <label className={`text-sm font-semibold ${key === "description" ? "md:col-span-2" : ""}`} key={key}>{key.replaceAll("_", " ")}<input className="field mt-1 font-normal" value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}<label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Publish this card publicly</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} /> Feature this card</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={popular} onChange={(e) => setPopular(e.target.checked)} /> Mark as popular</label><div className="text-sm text-muted">Provider status: {String(current.verification_status)} · data stamp: {String(current.provider_changed_at ?? "unknown")} · dataset date: {String(current.provider_as_of ?? "unknown")}</div></div>
      <p className="rounded-xl bg-sun/15 p-3 text-sm">Only mark issuer verified after adding an issuer source and its verification date. Blank values stay unknown. Source JSON starts empty so CardAdvisor provenance is retained.</p>
      <div className="grid gap-4 lg:grid-cols-2">{arrays.map((key) => <label className="panel p-4 text-sm font-semibold" key={key}>{key} JSON<textarea spellCheck={false} className="field mt-2 min-h-64 font-mono text-xs font-normal" value={json[key] ?? "[]"} onChange={(e) => setJson({ ...json, [key]: e.target.value })} /></label>)}<label className="panel p-4 text-sm font-semibold">Eligibility JSON<textarea spellCheck={false} className="field mt-2 min-h-40 font-mono text-xs font-normal" value={eligibility} onChange={(e) => setEligibility(e.target.value)} /></label><label className="panel p-4 text-sm font-semibold">Lounge access JSON<textarea spellCheck={false} className="field mt-2 min-h-40 font-mono text-xs font-normal" value={lounge} onChange={(e) => setLounge(e.target.value)} /></label></div>
      {Array.isArray(current.changes) && current.changes.length > 0 && <details className="panel p-4"><summary className="cursor-pointer font-semibold">Imported change history ({current.changes.length})</summary><ul className="mt-3 space-y-2 text-sm">{current.changes.map((item, i) => { const change = item as Record<string, unknown>; return <li key={String(change.id ?? i)} className="border-t border-line pt-2">{String(change.effective_date ?? "Date unknown")} · {String(change.title)} · {String(change.verification_tier ?? "verification unknown")} {typeof change.verification_url === "string" && <a className="text-ember underline" href={change.verification_url} target="_blank" rel="noreferrer">Source</a>}</li>; })}</ul></details>}
      <button type="button" disabled={busy} onClick={() => void save()} className="btn-primary disabled:opacity-50">{busy ? "Saving…" : "Save card research"}</button>
    </>}
    <p role="status" className="text-sm text-muted">{message}</p>
  </section>;
}
