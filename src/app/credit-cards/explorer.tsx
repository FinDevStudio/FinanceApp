"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { CreditCardSummary } from "@/lib/credit-cards/data";

function rupees(value: number | null | undefined) {
  return value == null ? "Not published" : value === 0 ? "₹0" : `₹${value.toLocaleString("en-IN")}`;
}

export function CreditCardExplorer({ cards, unavailable }: { cards: CreditCardSummary[]; unavailable: boolean }) {
  const [query, setQuery] = useState("");
  const [issuer, setIssuer] = useState("all");
  const [category, setCategory] = useState("all");
  const [fee, setFee] = useState("all");
  const [benefit, setBenefit] = useState("all");
  const [sort, setSort] = useState("name");
  const [selected, setSelected] = useState<string[]>([]);
  const issuers = useMemo(() => [...new Set(cards.map((card) => card.issuer))].sort(), [cards]);
  const categories = useMemo(() => [...new Set(cards.flatMap((card) => card.reward_categories))].sort(), [cards]);
  const benefits = useMemo(() => [...new Set(cards.flatMap((card) => card.benefits_tags))].sort(), [cards]);
  const visible = cards.filter((card) => {
    const q = query.trim().toLowerCase();
    return (!q || `${card.name} ${card.issuer} ${card.network ?? ""}`.toLowerCase().includes(q))
      && (issuer === "all" || card.issuer === issuer)
      && (category === "all" || card.reward_categories.includes(category))
      && (benefit === "all" || card.benefits_tags.includes(benefit))
      && (fee === "all" || (fee === "free" ? card.lifetime_free === true : fee === "under1500" ? card.annual_fee != null && card.annual_fee <= 1500 : card.annual_fee != null && card.annual_fee > 1500));
  });
  const sortedVisible = [...visible].sort((a, b) => sort === "fee_low" ? (a.annual_fee ?? Infinity) - (b.annual_fee ?? Infinity) || a.name.localeCompare(b.name) : sort === "fee_high" ? (b.annual_fee ?? -Infinity) - (a.annual_fee ?? -Infinity) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  const featured = cards.filter((card) => card.is_featured);
  const popular = cards.filter((card) => card.is_popular);
  function toggle(key: string) {
    setSelected((current) => current.includes(key) ? current.filter((item) => item !== key) : current.length < 4 ? [...current, key] : current);
  }
  const compareHref = `/credit-cards/compare?cards=${selected.map(encodeURIComponent).join(",")}`;
  if (unavailable) return <div className="panel p-6"><h2 className="text-xl font-bold">Credit card catalogue is not ready</h2><p className="mt-2 text-sm text-muted">Apply migration <code>202612100006_credit_card_intelligence.sql</code>, then run the “Credit card facts, rewards and lounge access” update from Admin. The directory only shows imported source records.</p></div>;
  if (cards.length === 0) return <div className="panel p-6"><h2 className="text-xl font-bold">Credit card list has not been imported yet</h2><p className="mt-2 text-sm text-muted">The catalogue is connected, but it has no published card records. Run the <code>Credit card facts, rewards and lounge access</code> update from Admin to import the CardAdvisor dataset. The list will appear here after the import completes.</p></div>;
  return <div>
    <section className="panel mb-6 p-5 md:p-6" aria-labelledby="card-finder-cta">
      <h2 id="card-finder-cta" className="font-display text-2xl font-bold">Find a card for your spending</h2>
      <p className="mt-1 text-sm text-muted">Match your usual categories and fee preference against published reward rules. No sign-in needed.</p>
      <Link href="/credit-cards/finder" className="btn-primary mt-4">Find my card</Link>
      <Link href="/credit-cards/calculator" className="ml-2 mt-4 inline-flex rounded-full border border-line px-5 py-3 text-sm font-bold">Calculate rewards</Link>
    </section>
    {(featured.length > 0 || popular.length > 0) && <section className="mb-6 grid gap-5 lg:grid-cols-2">{[["Featured cards", featured], ["Popular cards", popular]].filter(([, group]) => (group as CreditCardSummary[]).length > 0).map(([title, group]) => <div className="panel p-5" key={title as string}><h2 className="font-display text-xl font-bold">{title as string}</h2><ul className="mt-3 space-y-3">{(group as CreditCardSummary[]).slice(0, 4).map((card) => <li key={card.card_key}><Link href={`/credit-cards/${card.card_key}`} className="font-semibold text-brand underline">{card.name}</Link><span className="ml-2 text-xs text-muted">{card.issuer} · {card.annual_fee == null ? "fee not published" : `${rupees(card.annual_fee)} annual fee`}</span></li>)}</ul></div>)}</section>}
    <div className="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
      <label className="text-xs font-semibold text-muted">Search<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Card or issuer" className="field mt-1.5" /></label>
      <label className="text-xs font-semibold text-muted">Bank<select value={issuer} onChange={(e) => setIssuer(e.target.value)} className="field mt-1.5"><option value="all">All banks</option>{issuers.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="text-xs font-semibold text-muted">Reward category<select value={category} onChange={(e) => setCategory(e.target.value)} className="field mt-1.5"><option value="all">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="text-xs font-semibold text-muted">Annual fee<select value={fee} onChange={(e) => setFee(e.target.value)} className="field mt-1.5"><option value="all">Any known fee</option><option value="free">Lifetime free</option><option value="under1500">₹1,500 or less</option><option value="over1500">Over ₹1,500</option></select></label>
      <label className="text-xs font-semibold text-muted">Benefit type<select value={benefit} onChange={(e) => setBenefit(e.target.value)} className="field mt-1.5"><option value="all">Any benefit</option>{benefits.map((item) => <option key={item}>{item.replaceAll("_", " ")}</option>)}</select></label>
      <label className="text-xs font-semibold text-muted">Sort<select value={sort} onChange={(e) => setSort(e.target.value)} className="field mt-1.5"><option value="name">Card name</option><option value="fee_low">Annual fee: low to high</option><option value="fee_high">Annual fee: high to low</option></select></label>
    </div>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">{visible.length} cards · {selected.length}/4 selected to compare</p><div className="flex gap-2"><Link href="/credit-cards/alternatives" className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Find alternatives</Link><Link aria-disabled={selected.length < 2} className={`rounded-full px-4 py-2 text-sm font-semibold ${selected.length < 2 ? "pointer-events-none bg-canvas text-muted" : "bg-ink text-canvas"}`} href={compareHref}>Compare {selected.length >= 2 ? selected.length : "2–4"}</Link></div></div>
    {!visible.length && <div className="panel p-6 text-sm text-muted">No cards match those filters.</div>}
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{sortedVisible.map((card) => <li key={card.id} className="panel flex flex-col p-5">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-muted">{card.issuer}{card.network ? ` · ${card.network}` : ""}</p><Link href={`/credit-cards/${card.card_key}`} className="mt-1 block text-lg font-bold hover:text-brand">{card.name}</Link></div><input aria-label={`Select ${card.name} to compare`} type="checkbox" checked={selected.includes(card.card_key)} disabled={!selected.includes(card.card_key) && selected.length >= 4} onChange={() => toggle(card.card_key)} className="mt-1 h-5 w-5 accent-ink" /></div>
      <div className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-muted">Annual fee</p><p className="font-semibold">{rupees(card.annual_fee)}</p></div><div><p className="text-xs text-muted">Joining fee</p><p className="font-semibold">{rupees(card.joining_fee)}</p></div></div>
      {card.reward_categories.length > 0 && <p className="mt-4 line-clamp-2 text-xs text-muted">Reward categories: {card.reward_categories.join(", ")}</p>}
      {card.benefits_tags.length > 0 && <p className="mt-2 line-clamp-2 text-xs text-muted">Published benefit types: {card.benefits_tags.map((tag) => tag.replaceAll("_", " ")).join(", ")}</p>}
      <div className="mt-auto flex items-center justify-between gap-3 pt-5"><span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold">{card.availability === "OPEN" ? "Applications open" : card.availability === "PAUSED" ? "Applications paused" : card.availability === "INVITE_ONLY" ? "Invite only" : "Availability unknown"}</span><Link href={`/credit-cards/${card.card_key}`} className="text-sm font-bold text-brand underline">Details</Link></div>
    </li>)}</ul>
    <p className="mt-6 text-xs text-muted">Source facts are aggregated from CardAdvisor’s openly licensed dataset (CC BY 4.0). CardAdvisor attribution: <a href="https://cardadvisor.in/data" target="_blank" rel="noreferrer" className="underline">India Credit Card Facts</a>. Verify current fees and terms with the issuing bank.</p>
  </div>;
}
