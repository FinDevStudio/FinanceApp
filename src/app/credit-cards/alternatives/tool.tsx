"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { CreditCardToolData } from "@/lib/credit-cards/data";

const money = (value: number | null) => value == null ? "Not published" : `₹${Number(value).toLocaleString("en-IN")}`;
function categoryRates(card: CreditCardToolData) {
  const result = new Map<string, number>();
  for (const reward of card.rewards) {
    if (reward.effective_rate_pct == null || reward.cap_amount_rs != null || reward.merchant_scope) continue;
    result.set(reward.category, Math.max(result.get(reward.category) ?? -Infinity, reward.effective_rate_pct));
  }
  return result;
}
function loungeTotal(card: CreditCardToolData) {
  const lounge = card.lounge;
  if (!lounge) return null;
  if (lounge.domestic_unlimited || lounge.international_unlimited) return Infinity;
  if (lounge.domestic_present == null && lounge.international_present == null) return null;
  if (lounge.domestic_present === false && lounge.international_present === false) return 0;
  if (lounge.domestic_present === true && lounge.domestic_visits_year == null || lounge.international_present === true && lounge.international_visits_year == null) return null;
  return (lounge.domestic_visits_year ?? 0) + (lounge.international_visits_year ?? 0);
}

export function CreditCardAlternatives({ cards }: { cards: CreditCardToolData[] }) {
  const [currentKey, setCurrentKey] = useState("");
  const [cardQuery, setCardQuery] = useState("");
  const [criteria, setCriteria] = useState<string[]>(["lower_fee", "higher_rewards", "lifetime_free", "lower_forex"]);
  const current = cards.find((card) => card.card_key === currentKey);
  const alternatives = useMemo(() => {
    if (!current) return [];
    const sourceRates = categoryRates(current);
    return cards.filter((target) => target.card_key !== current.card_key).flatMap((target) => {
      const advantages: string[] = [], tradeoffs: string[] = [];
      if (criteria.includes("lower_fee")) {
        if (current.annual_fee != null && target.annual_fee != null && target.annual_fee < current.annual_fee) advantages.push(`Lower published annual fee (${money(target.annual_fee)} vs ${money(current.annual_fee)}).`);
        else if (current.annual_fee == null || target.annual_fee == null) tradeoffs.push("Annual-fee comparison is incomplete because a fee is not published for one of the cards.");
      }
      if (criteria.includes("lifetime_free") && target.lifetime_free === true && current.lifetime_free !== true) advantages.push("The source marks this alternative as lifetime free.");
      if (criteria.includes("lower_forex")) {
        if (target.forex_markup_pct != null && current.forex_markup_pct != null && target.forex_markup_pct < current.forex_markup_pct) advantages.push(`Lower published foreign transaction markup (${target.forex_markup_pct}% vs ${current.forex_markup_pct}%).`);
        else if (target.forex_markup_pct == null || current.forex_markup_pct == null) tradeoffs.push("Forex markup comparison is incomplete for at least one card.");
      }
      if (criteria.includes("higher_rewards")) {
        const targetRates = categoryRates(target);
        for (const [category, rate] of targetRates) if (sourceRates.has(category) && rate > sourceRates.get(category)!) advantages.push(`Higher uncapped general-scope effective reward rate in ${category} (${rate}% vs ${sourceRates.get(category)}%).`);
        for (const [category, rate] of sourceRates) if (targetRates.has(category) && targetRates.get(category)! < rate) tradeoffs.push(`Lower uncapped general-scope effective reward rate in ${category} (${targetRates.get(category)}% vs ${rate}%).`);
        if (!advantages.some((item) => item.includes("effective reward rate")) && !tradeoffs.some((item) => item.includes("effective reward rate"))) tradeoffs.push("No comparable uncapped general-scope reward rate is published for the same category.");
      }
      if (criteria.includes("travel")) {
        const oldVisits = loungeTotal(current), newVisits = loungeTotal(target);
        if (newVisits != null && oldVisits != null && newVisits > oldVisits) advantages.push(`More published airport lounge visits (${newVisits === Infinity ? "unlimited" : newVisits} vs ${oldVisits === Infinity ? "unlimited" : oldVisits} per year).`);
        else if (newVisits == null || oldVisits == null) tradeoffs.push("Lounge access is not comparable from the available facts.");
        else if (newVisits < oldVisits) tradeoffs.push(`Fewer published airport lounge visits (${newVisits} vs ${oldVisits} per year).`);
      }
      if (!advantages.length) return [];
      const cardTradeoffs = tradeoffs.length ? tradeoffs : ["The selected comparison did not identify a lower fee, weaker published rate or lounge trade-off; other terms still need review."];
      if (current.forex_markup_pct != null && target.forex_markup_pct != null && target.forex_markup_pct > current.forex_markup_pct && !cardTradeoffs.some((item) => item.includes("forex"))) cardTradeoffs.push(`Higher foreign transaction markup (${target.forex_markup_pct}% vs ${current.forex_markup_pct}%).`);
      if (target.annual_fee != null && current.annual_fee != null && target.annual_fee > current.annual_fee && !cardTradeoffs.some((item) => item.includes("annual fee"))) cardTradeoffs.push(`Higher annual fee (${money(target.annual_fee)} vs ${money(current.annual_fee)}).`);
      return [{ target, advantages, tradeoffs: cardTradeoffs }];
    });
  }, [cards, criteria, current]);
  function toggle(item: string) { setCriteria((list) => list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item]); }
  return <div>
    <section className="panel p-5 md:p-7"><label className="block text-sm font-semibold">Search your current card<input value={cardQuery} onChange={(e) => setCardQuery(e.target.value)} className="field mt-1.5" placeholder="Card name or issuer" /></label><label className="mt-3 block text-sm font-semibold">Your current card<select value={currentKey} onChange={(e) => setCurrentKey(e.target.value)} className="field mt-1.5"><option value="">Choose a card</option>{cards.filter((card) => `${card.name} ${card.issuer}`.toLowerCase().includes(cardQuery.trim().toLowerCase())).map((card) => <option key={card.card_key} value={card.card_key}>{card.name} — {card.issuer}</option>)}</select></label>
      <fieldset className="mt-5"><legend className="text-sm font-semibold">What should we compare?</legend><div className="mt-2 flex flex-wrap gap-2">{[["lower_fee", "Lower annual fee"], ["higher_rewards", "Better comparable reward rate"], ["lifetime_free", "Lifetime-free alternative"], ["lower_forex", "Lower forex markup"], ["travel", "More lounge access"]].map(([key, label]) => <label key={key} className="flex items-center gap-2 rounded-full border border-line px-3 py-2 text-xs"><input type="checkbox" checked={criteria.includes(key)} onChange={() => toggle(key)} className="h-4 w-4 accent-ink" />{label}</label>)}</div></fieldset>
      <p className="mt-4 text-xs text-muted">Comparisons require values for both cards. Missing values are reported as unknown. We do not compare unlike point currencies as if they had the same value.</p>
    </section>
    {current && <section className="mt-6" aria-live="polite"><h2 className="font-display text-2xl font-bold">Alternatives to {current.name}</h2>{alternatives.length ? <ul className="mt-3 grid gap-4 lg:grid-cols-2">{alternatives.slice(0, 12).map(({ target, advantages, tradeoffs }) => <li key={target.card_key} className="panel p-5"><p className="text-xs font-semibold uppercase text-muted">{target.issuer}</p><Link href={`/credit-cards/${target.card_key}`} className="mt-1 block text-lg font-bold text-brand underline">{target.name}</Link><h3 className="mt-4 text-sm font-bold">Advantages</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{advantages.map((item) => <li key={item}>{item}</li>)}</ul><h3 className="mt-4 text-sm font-bold">Trade-offs and gaps</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">{tradeoffs.map((item) => <li key={item}>{item}</li>)}</ul><Link href={`/credit-cards/compare?cards=${encodeURIComponent(current.card_key)},${encodeURIComponent(target.card_key)}`} className="mt-4 inline-block text-sm font-semibold text-brand underline">Compare side by side</Link></li>)}</ul> : <p className="panel mt-3 p-5 text-sm text-muted">The available published facts do not show a clear alternative for those criteria. Try selecting other comparison goals.</p>}</section>}
  </div>;
}

function targetRatesHas(card: CreditCardToolData, category: string) {
  return card.rewards.some((reward) => reward.category === category && reward.effective_rate_pct != null && reward.cap_amount_rs == null && !reward.merchant_scope);
}

