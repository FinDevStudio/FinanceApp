import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { getCreditCard } from "@/lib/credit-cards/data";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Compare Credit Cards | Fundscope", description: "Compare two to four credit cards side by side using their published fees, rewards, eligibility and benefits.", alternates: { canonical: "/credit-cards/compare" }, robots: { index: false, follow: true } };
type Props = { searchParams: Promise<{ cards?: string }> };
const fmt = (value: number | null | undefined, unit = "INR") => value == null ? "Not published" : unit === "PCT" ? `${value}%` : `₹${Number(value).toLocaleString("en-IN")}`;

export default async function CompareCreditCards({ searchParams }: Props) {
  const { cards: param } = await searchParams;
  const keys = [...new Set((param ?? "").split(",").map((value) => decodeURIComponent(value).trim()).filter((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)))];
  if (keys.length < 2 || keys.length > 4) return <PageShell title="Compare credit cards" intro="Choose two to four cards from the directory to compare their published fees, rewards and limitations."><div className="panel p-6"><p className="text-sm text-muted">Select between 2 and 4 cards to build a comparison.</p><Link href="/credit-cards" className="btn-primary mt-4">Choose cards</Link></div></PageShell>;
  const loaded = await Promise.all(keys.map((key) => getCreditCard(key)));
  const selected = loaded.filter((card): card is NonNullable<typeof card> => Boolean(card));
  if (selected.length !== keys.length) return <PageShell title="Compare credit cards" intro="Some selected card records are not available."><div className="panel p-6"><p className="text-sm text-muted">One or more cards could not be loaded. Choose currently published cards from the directory.</p><Link href="/credit-cards" className="btn-primary mt-4">Back to credit cards</Link></div></PageShell>;
  const categories = [...new Set(selected.flatMap((card) => card.rewards.map((reward) => reward.category)))].sort();
  const rows: { label: string; values: (string | null)[] }[] = [
    { label: "Issuer / network", values: selected.map((card) => `${card.issuer}${card.network ? ` · ${card.network}` : ""}`) },
    { label: "New applications", values: selected.map((card) => card.availability ?? "Not published") },
    { label: "Lifetime free", values: selected.map((card) => card.lifetime_free == null ? null : card.lifetime_free ? "Yes" : "No") },
    { label: "Joining fee", values: selected.map((card) => fmt(card.fees.find((fee) => fee.fee_type === "joining")?.amount)) },
    { label: "Annual / renewal fee", values: selected.map((card) => fmt(card.fees.find((fee) => fee.fee_type === "annual")?.amount)) },
    { label: "Redemption fee", values: selected.map((card) => { const fee = card.fees.find((item) => item.fee_type === "redemption"); return fee ? `${fmt(fee.amount, fee.unit)}${fee.frequency ? ` / ${fee.frequency}` : ""}${fee.conditions ? ` (${fee.conditions})` : ""}` : null; }) },
    { label: "Annual-fee waiver", values: selected.map((card) => { const fee = card.fees.find((item) => item.fee_type === "annual"); return fee?.waiver_spend == null ? null : `At ${fmt(fee.waiver_spend)} qualifying annual spend`; }) },
    { label: "Forex markup", values: selected.map((card) => fmt(card.fees.find((fee) => fee.fee_type === "forex_markup")?.amount, "PCT")) },
    { label: "Monthly finance charge", values: selected.map((card) => fmt(card.fees.find((fee) => fee.fee_type === "monthly_apr")?.amount, "PCT")) },
    ...categories.map((category) => ({ label: `Reward: ${category}`, values: selected.map((card) => { const rules = card.rewards.filter((item) => item.category === category); return rules.length ? rules.map((rule) => `${rule.effective_rate_pct == null ? "Rate unavailable" : `${rule.effective_rate_pct}%`}${rule.cap_amount_rs == null ? "" : ` · cap ${fmt(rule.cap_amount_rs)} ${rule.cap_period ?? ""}${rule.cap_basis === "unknown" ? " (basis unknown)" : ""}`}${rule.merchant_scope ? ` · ${rule.merchant_scope}` : ""}`).join("; ") : null; }) })),
    { label: "Point value", values: selected.map((card) => { const values = [...new Set(card.rewards.map((rule) => rule.point_value_paisa).filter((value): value is number => value != null))]; return values.length ? values.map((value) => `${value} paisa`).join(", ") : null; }) },
    { label: "Welcome benefits", values: selected.map(() => null) },
    { label: "Published benefit types", values: selected.map((card) => card.benefits.length ? [...new Set(card.benefits.map((item) => item.title).filter(Boolean))].join(", ") : null) },
    { label: "Lounge access", values: selected.map((card) => { const lounge = card.lounge; if (!lounge) return null; const describe = (name: string, present: boolean | null, unlimited: boolean | null, count: number | null, cap: number | null) => present == null ? `${name}: not published` : !present ? null : `${name}: ${unlimited ? "unlimited" : count == null ? "count not published" : `${count}/year`}${cap == null ? "" : `, ${cap}/quarter`}`; return [describe("Domestic", lounge.domestic_present, lounge.domestic_unlimited, lounge.domestic_visits_year, lounge.domestic_per_quarter), describe("International", lounge.international_present, lounge.international_unlimited, lounge.international_visits_year, lounge.international_per_quarter), describe("Railway", lounge.railway_present, null, lounge.railway_visits_year, lounge.railway_per_quarter)].filter(Boolean).join("; ") || "No lounge access listed"; }) },
    { label: "Eligibility", values: selected.map((card) => { const age = card.eligibility?.min_age_years == null ? null : `Min age ${card.eligibility.min_age_years}`; const income = card.eligibility?.min_income_monthly == null ? null : `Income ₹${Number(card.eligibility.min_income_monthly).toLocaleString("en-IN")}/month`; return [income, age, card.eligibility?.requirements].filter(Boolean).join("; ") || null; }) },
    { label: "Known exclusions", values: selected.map((card) => card.exclusions.length ? card.exclusions.map((item) => `${item.category}${item.details ? `: ${item.details}` : ""}`).join("; ") : null) },
  ];
  const origin = process.env.APP_URL?.replace(/\/$/, "");
  const jsonLd = origin ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: origin }, { "@type": "ListItem", position: 2, name: "Credit Cards", item: `${origin}/credit-cards` }, { "@type": "ListItem", position: 3, name: "Compare cards", item: `${origin}/credit-cards/compare` }] } : null;
  return <PageShell title="Compare credit cards" intro="Compare the facts and trade-offs side by side. Differences are highlighted; the page does not declare one card a universal winner.">
    <div className="mb-4 flex flex-wrap gap-2">{selected.map((card) => <Link key={card.card_key} href={`/credit-cards/${card.card_key}`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">{card.name} ↗</Link>)}</div>
    <div className="panel overflow-x-auto"><table className="w-full min-w-[48rem] border-collapse text-left text-sm"><thead><tr className="bg-canvas"><th className="sticky left-0 z-10 min-w-48 p-4">Feature</th>{selected.map((card) => <th key={card.card_key} className="min-w-56 p-4 align-top"><Link href={`/credit-cards/${card.card_key}`} className="font-bold text-brand underline">{card.name}</Link><span className="mt-1 block text-xs font-normal text-muted">{card.issuer}</span></th>)}</tr></thead><tbody>{rows.map((row) => {
      const normalized = row.values.map((value) => value?.trim().toLowerCase() ?? "not published");
      const differs = new Set(normalized).size > 1;
      return <tr key={row.label} className="border-t border-line"><th className="sticky left-0 bg-surface p-4 align-top font-semibold">{row.label}</th>{row.values.map((value, index) => <td key={selected[index].card_key} className={`p-4 align-top ${differs && normalized[index] !== "not published" ? "bg-sun/15" : ""}`}>{value ?? "Not published"}</td>)}</tr>;
    })}</tbody></table></div>
    <p className="mt-4 text-xs text-muted">Highlighted cells indicate a difference among the selected cards. “Not published” means the available source did not provide a value; it is not zero or proof the feature is absent. All CardAdvisor facts are attributed to its <a href="https://cardadvisor.in/data" className="underline" target="_blank" rel="noreferrer">CC BY 4.0 dataset</a>. Verify current terms with each issuer.</p>
    {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
  </PageShell>;
}
