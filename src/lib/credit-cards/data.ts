import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import type { CardAdvisorReward } from "./core";

export type CreditCard = {
  id: string;
  card_key: string;
  name: string;
  issuer: string;
  network: string | null;
  tier: string | null;
  category_tags: string[];
  is_featured: boolean;
  is_popular: boolean;
  availability: string | null;
  lifetime_free: boolean | null;
  is_published: boolean;
  verification_status: string;
  official_url: string | null;
  image_url: string | null;
  description: string | null;
  cardadvisor_url: string | null;
  provider_changed_at: string | null;
  provider_as_of: string | null;
  dataset_version: string | null;
  source_fetched_at: string | null;
  last_verified_at: string | null;
};
export type CreditCardSummary = CreditCard & { joining_fee: number | null; annual_fee: number | null; fee_waiver_spend: number | null; annual_redemption_fee: number | null; forex_markup_pct: number | null; benefits_tags: string[]; reward_categories: string[] };
export type CardFee = { id: string; fee_type: string; amount: number | null; unit: string; frequency: string | null; tax_inclusive: boolean | null; waiver_spend: number | null; waiver_period: string | null; conditions: string | null };
export type CardReward = CardAdvisorReward & { id: string; category: string; effective_rate_pct: number | null; point_value_paisa: number | null; cap_amount_rs: number | null; cap_period: string | null; cap_basis: string | null; merchant_scope: string | null; minimum_transaction_rs: number | null; conditions: string | null };
export type CardBenefit = { id: string; benefit_type: string; title: string | null; details: string | null; quantifiable_value: number | null; value_unit: string | null; period: string | null; conditions: string | null };
export type CardSource = { id: string; source_name: string; source_type: string; title: string; source_url: string; fetched_at: string | null; effective_date: string | null; verified_at: string | null; verification_status: string };
export type CardLounge = { domestic_present: boolean | null; domestic_visits_year: number | null; domestic_per_quarter: number | null; domestic_unlimited: boolean | null; international_present: boolean | null; international_visits_year: number | null; international_per_quarter: number | null; international_unlimited: boolean | null; railway_present: boolean | null; railway_visits_year: number | null; railway_per_quarter: number | null; spend_gate: string | null; spend_gate_amount_rs: number | null; spend_gate_window: string | null; guest_rules: string | null; programme: string | null };
export type CardEligibility = { min_income_monthly: number | null; min_age_years: number | null; max_age_years: number | null; employment_types: string[] | null; requirements: string | null };
export type CardChange = { id: string; effective_date: string | null; announced_date: string | null; change_type: string | null; direction: string | null; title: string; before_value: unknown; after_value: unknown; verification_tier: string | null; verification_url: string | null };
export type CreditCardResearch = CreditCard & { fees: CardFee[]; rewards: CardReward[]; benefits: CardBenefit[]; exclusions: { id: string; category: string; details: string | null }[]; sources: CardSource[]; eligibility: CardEligibility | null; lounge: CardLounge | null; changes: CardChange[] };
export type CreditCardToolData = CreditCardSummary & { rewards: CardReward[]; benefits: CardBenefit[]; benefits_tags: string[]; exclusions: { category: string; details: string | null }[]; lounge: CardLounge | null };

/** The database hands back at most 1,000 rows at a time, and these tables hold more. */
async function everyRow(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ data: any[] | null; error: unknown }> {
  try { return { data: await fetchAll<any>(page), error: null }; } catch (error) { return { data: null, error }; }
}

const withType = (rows: any[]) => rows.map((row) => ({ ...row, rewardType: row.reward_type ?? null })) as CardReward[];

export async function getCreditCards() {
  const db = await createClient();
  if (!db) return { cards: [] as CreditCardSummary[], unavailable: true };
  const { data, error } = await db.from("credit_cards").select("*").eq("is_published", true).order("name");
  if (error) return { cards: [] as CreditCardSummary[], unavailable: true };
  const base = (data ?? []) as CreditCard[];
  if (!base.length) return { cards: [] as CreditCardSummary[], unavailable: false };
  const ids = base.map((card) => card.id);
  const [fees, rewards, benefits] = await Promise.all([
    everyRow((from, to) => db.from("credit_card_fees").select("card_id,fee_type,amount,waiver_spend,frequency").in("card_id", ids).order("id").range(from, to)),
    everyRow((from, to) => db.from("credit_card_rewards").select("card_id,category").in("card_id", ids).order("id").range(from, to)),
    everyRow((from, to) => db.from("credit_card_benefits").select("id,card_id,benefit_type,title,details,quantifiable_value,value_unit,period,conditions").in("card_id", ids).order("id").range(from, to)),
  ]);
  if (fees.error || rewards.error || benefits.error) return { cards: [] as CreditCardSummary[], unavailable: true };
  const feeByCard = new Map<string, { joining_fee: number | null; annual_fee: number | null; fee_waiver_spend: number | null; annual_redemption_fee: number | null; forex_markup_pct: number | null }>();
  for (const fee of fees.data ?? []) {
    const row = feeByCard.get(fee.card_id) ?? { joining_fee: null, annual_fee: null, fee_waiver_spend: null, annual_redemption_fee: null, forex_markup_pct: null };
    if (fee.fee_type === "joining") row.joining_fee = fee.amount;
    if (fee.fee_type === "annual") { row.annual_fee = fee.amount; row.fee_waiver_spend = fee.waiver_spend; }
    if (fee.fee_type === "forex_markup") row.forex_markup_pct = fee.amount;
    if (fee.fee_type === "redemption" && ["annual", "yearly", "per_year"].includes((fee.frequency ?? "").toLowerCase())) row.annual_redemption_fee = fee.amount;
    feeByCard.set(fee.card_id, row);
  }
  const tags = (table: { card_id: string; category?: string; benefit_type?: string }[], key: "category" | "benefit_type") => {
    const map = new Map<string, string[]>();
    for (const row of table) if (row[key]) map.set(row.card_id, [...(map.get(row.card_id) ?? []), row[key]!]);
    return map;
  };
  const rewardTags = tags(rewards.data ?? [], "category"), benefitTags = tags(benefits.data ?? [], "benefit_type");
  return { cards: base.map((card) => ({ ...card, ...(feeByCard.get(card.id) ?? { joining_fee: null, annual_fee: null, fee_waiver_spend: null, annual_redemption_fee: null, forex_markup_pct: null }), benefits_tags: benefitTags.get(card.id) ?? [], reward_categories: rewardTags.get(card.id) ?? [] })), unavailable: false };
}

export async function getCreditCard(cardKey: string): Promise<CreditCardResearch | null> {
  const db = await createClient();
  if (!db) return null;
  const { data: card, error } = await db.from("credit_cards").select("*").eq("card_key", cardKey).eq("is_published", true).maybeSingle();
  if (error || !card) return null;
  const id = card.id as string;
  const [fees, rewards, benefits, exclusions, sources, eligibility, lounge, changes] = await Promise.all([
    db.from("credit_card_fees").select("*").eq("card_id", id).order("fee_type"),
    db.from("credit_card_rewards").select("*").eq("card_id", id).order("category"),
    db.from("credit_card_benefits").select("*").eq("card_id", id).order("benefit_type"),
    db.from("credit_card_exclusions").select("id,category,details").eq("card_id", id).order("category"),
    db.from("credit_card_sources").select("id,source_name,source_type,title,source_url,fetched_at,effective_date,verified_at,verification_status").eq("card_id", id).order("fetched_at", { ascending: false }),
    db.from("credit_card_eligibility").select("min_income_monthly,min_age_years,max_age_years,employment_types,requirements").eq("card_id", id).maybeSingle(),
    db.from("credit_card_lounge_access").select("*").eq("card_id", id).maybeSingle(),
    db.from("credit_card_change_history").select("id,effective_date,announced_date,change_type,direction,title,before_value,after_value,verification_tier,verification_url").eq("card_id", id).order("effective_date", { ascending: false }).limit(20),
  ]);
  if ([fees, rewards, benefits, exclusions, sources, eligibility, lounge, changes].some((result) => result.error)) return null;
  return {
    ...(card as CreditCard), fees: (fees.data ?? []) as CardFee[], rewards: withType(rewards.data ?? []), benefits: (benefits.data ?? []) as CardBenefit[], exclusions: exclusions.data ?? [], sources: (sources.data ?? []) as CardSource[], eligibility: eligibility.data as CardEligibility | null, lounge: lounge.data as CardLounge | null, changes: (changes.data ?? []) as CardChange[],
  };
}

export async function getCreditCardsByKeys(keys: string[]) {
  const db = await createClient();
  if (!db || !keys.length) return [] as CreditCard[];
  const { data, error } = await db.from("credit_cards").select("*").eq("is_published", true).in("card_key", keys);
  return error ? [] as CreditCard[] : (data ?? []) as CreditCard[];
}

export async function getCreditCardToolData() {
  const { cards, unavailable } = await getCreditCards();
  if (unavailable || !cards.length) return { cards: [] as CreditCardToolData[], unavailable };
  const db = await createClient();
  if (!db) return { cards: [] as CreditCardToolData[], unavailable: true };
  const ids = cards.map((card) => card.id);
  const [rewards, benefits, exclusions, lounges] = await Promise.all([
    everyRow((from, to) => db.from("credit_card_rewards").select("*").in("card_id", ids).order("category").order("id").range(from, to)),
    everyRow((from, to) => db.from("credit_card_benefits").select("id,card_id,benefit_type,title,details,quantifiable_value,value_unit,period,conditions").in("card_id", ids).order("id").range(from, to)),
    everyRow((from, to) => db.from("credit_card_exclusions").select("card_id,category,details").in("card_id", ids).order("id").range(from, to)),
    everyRow((from, to) => db.from("credit_card_lounge_access").select("*").in("card_id", ids).order("card_id").range(from, to)),
  ]);
  if (rewards.error || benefits.error || exclusions.error || lounges.error) return { cards: [] as CreditCardToolData[], unavailable: true };
  return { cards: cards.map((card) => ({
    ...card,
    rewards: withType((rewards.data ?? []).filter((row) => row.card_id === card.id)),
    benefits: (benefits.data ?? []).filter((row) => row.card_id === card.id) as CardBenefit[],
    benefits_tags: (benefits.data ?? []).filter((row) => row.card_id === card.id).map((row) => row.benefit_type),
    exclusions: (exclusions.data ?? []).filter((row) => row.card_id === card.id).map((row) => ({ category: row.category, details: row.details })),
    lounge: ((lounges.data ?? []).find((row) => row.card_id === card.id) as CardLounge | undefined) ?? null,
  })), unavailable: false };
}

