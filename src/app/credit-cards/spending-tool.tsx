"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { estimateCard, SPENDING_CATEGORIES, type CardAdvisorCard, type SpendByCategory } from "@/lib/credit-cards/core";
import type { CreditCardToolData } from "@/lib/credit-cards/data";

type Props = { cards: CreditCardToolData[]; mode: "finder" | "calculator"; initialCard?: string };
const money = (value: number | null | undefined) => value == null ? "Not available" : `${Math.round(value) < 0 ? "−" : ""}₹${Math.abs(Math.round(value)).toLocaleString("en-IN")}`;
const bene = ["Lounge access", "Cashback", "Shopping rewards", "Travel benefits", "Dining", "Fuel waiver", "Low forex markup", "Premium lifestyle"];
// Some of what people ask for is listed as a benefit, the rest only shows up in the reward rates and fees.
const hasBenefit = (card: CreditCardToolData, wanted: string) => {
  const perk = (...types: string[]) => card.benefits_tags.some((tag) => types.includes(tag));
  const earns = (category: string) => card.rewards.some((reward) => reward.category === category);
  switch (wanted) {
    case "Lounge access": return perk("lounge_access");
    case "Cashback": return card.rewards.some((reward) => reward.rewardType === "CASHBACK");
    case "Shopping rewards": return earns("ONLINE_SHOPPING");
    case "Travel benefits": return earns("TRAVEL") || perk("hotel_membership");
    case "Dining": return earns("DINING");
    case "Fuel waiver": return perk("fuel_waiver");
    case "Low forex markup": return card.forex_markup_pct != null && card.forex_markup_pct <= 2;
    case "Premium lifestyle": return perk("golf", "concierge", "movie_ticket");
    default: return false;
  }
};
const feePrefMatch = (feePref: string, card: CreditCardToolData) => feePref === "any" || feePref === "higher" || (feePref === "free" ? card.lifetime_free === true : card.annual_fee != null && (feePref === "500" ? card.annual_fee <= 500 : feePref === "1500" ? card.annual_fee > 500 && card.annual_fee <= 1500 : feePref === "5000" ? card.annual_fee > 1500 && card.annual_fee <= 5000 : true));
const knownAnnualBenefits = (card: CreditCardToolData) => card.benefits.filter((benefit) => benefit.quantifiable_value != null && ["inr", "rupees", "rs"].includes((benefit.value_unit ?? "").toLowerCase()) && ["annual", "year", "yearly"].includes((benefit.period ?? "").toLowerCase()) && !benefit.conditions).reduce((sum, benefit) => sum + (benefit.quantifiable_value ?? 0), 0);

function toEstimateCard(card: CreditCardToolData): CardAdvisorCard {
  return {
    cardKey: card.card_key, name: card.name, issuer: card.issuer,
    annualFeeRs: card.annual_fee, joiningFeeRs: card.joining_fee, feeWaiverSpendRs: card.fee_waiver_spend,
    rewards: card.rewards.map((reward) => ({ category: reward.category, rewardType: reward.rewardType, ratePct: reward.effective_rate_pct, monthlyCapRs: reward.cap_amount_rs, pointValuePaisa: reward.point_value_paisa, merchants: reward.merchant_scope })),
    excludedCategories: card.exclusions.map((rule) => rule.category),
  };
}

export function CreditCardSpendingTool({ cards, mode, initialCard = "" }: Props) {
  const isFinder = mode === "finder";
  const [selectedCategories, setSelectedCategories] = useState<string[]>(SPENDING_CATEGORIES.map(([key]) => key));
  const [spend, setSpend] = useState<SpendByCategory>({});
  const [feePref, setFeePref] = useState("any");
  const [rewardPref, setRewardPref] = useState("any");
  const [important, setImportant] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const [intent, setIntent] = useState("additional");
  const [likes, setLikes] = useState("");
  const [dislikes, setDislikes] = useState("");
  const [calculatorCard, setCalculatorCard] = useState(initialCard);
  const [ran, setRan] = useState(false);
  const selectedSpend = Object.fromEntries(selectedCategories.map((key) => [key, Math.max(0, Number(spend[key]) || 0)]));
  const results = useMemo(() => {
    if (!ran) return [];
    return cards.filter((card) => (intent !== "alternative" || card.card_key !== current) && !["PAUSED", "INVITE_ONLY"].includes(card.availability ?? "")).flatMap((card) => {
    const estimate = estimateCard(toEstimateCard(card), selectedSpend, knownAnnualBenefits(card), card.annual_redemption_fee);
      const matchedBenefits = important.filter((item) => hasBenefit(card, item));
      // Fee and reward type are requirements; the benefits ticked are preferences.
      const rewardMatch = rewardPref === "any" || card.rewards.some((reward) => reward.rewardType?.toLowerCase().includes(rewardPref));
      if (!feePrefMatch(feePref, card) || !rewardMatch) return [];
      if (!estimate.breakdown.length && !matchedBenefits.length) return [];
      return [{ card, estimate, matchedBenefits }];
    }).sort((a, b) => b.matchedBenefits.length - a.matchedBenefits.length
      || (b.estimate.subsequentYearNet ?? -Infinity) - (a.estimate.subsequentYearNet ?? -Infinity)
      || b.estimate.annualRewards - a.estimate.annualRewards);
  }, [cards, current, feePref, important, intent, ran, rewardPref, selectedSpend]);

  const calcCard = cards.find((card) => card.card_key === calculatorCard);
  const calcEstimate = calcCard ? estimateCard(toEstimateCard(calcCard), selectedSpend, knownAnnualBenefits(calcCard), calcCard.annual_redemption_fee) : null;
  const selectedCard = cards.find((card) => card.card_key === calculatorCard);
  function toggleCategory(key: string) { setSelectedCategories((items) => items.includes(key) ? items.filter((item) => item !== key) : [...items, key]); }
  function toggleBenefit(item: string) { setImportant((items) => items.includes(item) ? items.filter((x) => x !== item) : [...items, item]); }

  return <div className="space-y-6">
    <section className="panel p-5 md:p-7">
      <h2 className="text-xl font-bold">{isFinder ? "Your spending and preferences" : "Choose a card and enter monthly spending"}</h2>
      <p className="mt-1 text-sm text-muted">Enter estimates by category. Do not enter card numbers, security codes, passwords or bank account information.</p>
      <fieldset className="mt-5"><legend className="text-sm font-semibold">What do you spend on?</legend><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{SPENDING_CATEGORIES.map(([key, label]) => <label key={key} className="flex items-center gap-2 rounded-xl border border-line p-3 text-sm"><input type="checkbox" checked={selectedCategories.includes(key)} onChange={() => toggleCategory(key)} className="h-4 w-4 accent-ink" />{label}</label>)}</div></fieldset>
      <fieldset className="mt-5"><legend className="text-sm font-semibold">Approximate monthly spending</legend><div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{SPENDING_CATEGORIES.filter(([key]) => selectedCategories.includes(key)).map(([key, label]) => <label key={key} className="text-xs font-semibold text-muted">{label}<div className="mt-1 flex items-center"><span className="rounded-l-xl border border-r-0 border-line bg-canvas px-3 py-3 text-sm">₹</span><input type="number" min="0" max="100000000" step="500" inputMode="numeric" value={spend[key] ?? ""} onChange={(e) => setSpend((s) => ({ ...s, [key]: Math.max(0, Number(e.target.value) || 0) }))} className="field rounded-l-none" placeholder="0" /></div></label>)}</div><p className="mt-3 text-sm font-semibold">Total entered: {money(Object.values(selectedSpend).reduce((sum, amount) => sum + amount, 0))} per month</p></fieldset>
      {isFinder ? <>
        <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Preferred rewards<select className="field mt-1.5" value={rewardPref} onChange={(e) => setRewardPref(e.target.value)}><option value="any">No preference</option><option value="cashback">Direct cashback</option><option value="point">Reward points</option><option value="mile">Travel miles</option><option value="discount">Discounts and offers</option></select></label><label className="text-sm font-semibold">Annual fee preference<select className="field mt-1.5" value={feePref} onChange={(e) => setFeePref(e.target.value)}><option value="any">No strict preference</option><option value="free">Lifetime free</option><option value="500">Up to ₹500</option><option value="1500">₹500–₹1,500</option><option value="5000">₹1,500–₹5,000</option><option value="higher">Higher fees if benefits justify them</option></select></label></div>
        <fieldset className="mt-5"><legend className="text-sm font-semibold">Important benefits</legend><div className="mt-2 flex flex-wrap gap-2">{bene.map((item) => <label key={item} className="flex items-center gap-2 rounded-full border border-line px-3 py-2 text-xs"><input type="checkbox" checked={important.includes(item)} onChange={() => toggleBenefit(item)} className="h-4 w-4 accent-ink" />{item}</label>)}</div></fieldset>
        <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Existing card (optional)<select value={current} onChange={(e) => setCurrent(e.target.value)} className="field mt-1.5"><option value="">Skip</option>{cards.map((card) => <option key={card.card_key} value={card.card_key}>{card.name} — {card.issuer}</option>)}</select></label><label className="text-sm font-semibold">I am looking for<select value={intent} onChange={(e) => setIntent(e.target.value)} className="field mt-1.5"><option value="additional">An additional card</option><option value="alternative">An alternative to my current card</option></select></label></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">What you like about your current card (optional)<textarea value={likes} onChange={(e) => setLikes(e.target.value)} maxLength={500} className="field mt-1.5 min-h-20" /></label><label className="text-sm font-semibold">What you dislike (optional)<textarea value={dislikes} onChange={(e) => setDislikes(e.target.value)} maxLength={500} className="field mt-1.5 min-h-20" /></label></div>
      </> : <label className="mt-5 block text-sm font-semibold">Card<select value={calculatorCard} onChange={(e) => setCalculatorCard(e.target.value)} className="field mt-1.5"><option value="">Choose a card</option>{cards.map((card) => <option key={card.card_key} value={card.card_key}>{card.name} — {card.issuer}</option>)}</select></label>}
      <button type="button" onClick={() => setRan(true)} className="btn-primary mt-5">{isFinder ? "Show matching cards" : "Calculate estimated rewards"}</button>
    </section>

    {!isFinder && calcEstimate && selectedCard && <EstimateCard card={selectedCard} estimate={calcEstimate} />}
    {isFinder && ran && <section aria-live="polite"><div className="mb-3"><h2 className="font-display text-2xl font-bold">Cards matching your preferences</h2><p className="text-sm text-muted">Cards with the benefits you ticked come first, then the most left after the annual fee on your spending. Check the terms before applying.</p></div>{!results.length ? <div className="panel p-5 text-sm text-muted">No published card facts matched those spending categories and benefits. Try broader categories or a different fee preference.</div> : <div className="grid gap-4 lg:grid-cols-2">{results.slice(0, 12).map(({ card, estimate, matchedBenefits }) => <div key={card.card_key}><EstimateCard card={card} estimate={estimate} /><p className="px-3 pt-2 text-xs text-muted">{matchedBenefits.length ? `Has ${matchedBenefits.join(", ")}. ` : ""}{likes || dislikes ? "Your optional likes/dislikes are shown for context only and do not alter the calculation." : ""}</p></div>)}</div>}</section>}
    <p className="text-xs text-muted">Estimates use published general reward rates. Caps are counted at their smallest meaning, offers tied to named merchants are left out, and fees exclude GST. No monetary value is assigned to lounge visits or other non-cash perks. Figures are not guaranteed earnings, approval predictions, or financial advice.</p>
  </div>;
}

function EstimateCard({ card, estimate }: { card: CreditCardToolData; estimate: ReturnType<typeof estimateCard> }) {
  return <article className="panel p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase text-muted">{card.issuer} · {card.network ?? "Network not listed"}</p><Link href={`/credit-cards/${card.card_key}`} className="mt-1 block text-lg font-bold text-brand underline">{card.name}</Link></div><span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold">{estimate.completeness === "complete" ? "Calculation inputs available" : estimate.completeness === "partial" ? "Partial estimate" : "Reward estimate unavailable"}</span></div>
    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6"><div><dt className="text-xs text-muted">Monthly rewards</dt><dd className="font-bold">{money(estimate.monthlyRewards)}</dd></div><div><dt className="text-xs text-muted">Annual rewards</dt><dd className="font-bold">{money(estimate.annualRewards)}</dd></div><div><dt className="text-xs text-muted">Published annual benefit value</dt><dd className="font-bold">{money(estimate.annualQuantifiableBenefits)}</dd></div><div><dt className="text-xs text-muted">Annual fee</dt><dd className="font-bold">{money(estimate.annualFee)}</dd></div><div><dt className="text-xs text-muted">Annual redemption fee</dt><dd className="font-bold">{money(estimate.annualRedemptionFee)}</dd></div><div><dt className="text-xs text-muted">First-year joining fee</dt><dd className="font-bold">{money(estimate.firstYearJoiningFee)}</dd></div></dl>
    <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-canvas p-3 text-sm"><p>Estimated first-year net benefit<br /><b>{money(estimate.firstYearNet)}</b></p><p>Estimated ongoing net benefit<br /><b>{money(estimate.subsequentYearNet)}</b></p></div>
    {estimate.breakdown.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[25rem] text-left text-xs"><thead><tr className="border-b border-line text-muted"><th className="py-2">Category</th><th>Monthly spend</th><th>Effective reward rate</th><th>Estimated reward</th></tr></thead><tbody>{estimate.breakdown.map((row, i) => <tr key={`${row.category}-${i}`} className="border-b border-line"><td className="py-2">{row.category}</td><td>{money(row.monthlySpend)}</td><td>{row.ratePct}%</td><td>{money(row.monthlyReward)}</td></tr>)}</tbody></table></div>}
    {estimate.limits.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">{estimate.limits.slice(0, 4).map((limit) => <li key={limit}>{limit}</li>)}</ul>}
  </article>;
}

