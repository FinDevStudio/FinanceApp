export type CardAdvisorReward = {
  category: string;
  rewardType?: string | null;
  ratePct?: number | null;
  monthlyCapRs?: number | null;
  pointValuePaisa?: number | null;
  merchants?: string | null;
};

export type CardAdvisorCard = {
  cardKey: string;
  name: string;
  issuer: string;
  network?: string | null;
  tier?: string | null;
  annualFeeRs?: number | null;
  joiningFeeRs?: number | null;
  lifetimeFree?: boolean;
  feeWaiverSpendRs?: number | null;
  forexMarkupPct?: number | null;
  aprMonthlyPct?: number | null;
  minSalaryRs?: number | null;
  minAgeYears?: number | null;
  maxAgeYears?: number | null;
  rewardRateMinPct?: number | null;
  rewardRateMaxPct?: number | null;
  lastVerified?: string | null;
  url?: string | null;
  availability?: string | null;
  rewards?: CardAdvisorReward[];
  perks?: { perkType?: string }[];
  excludedCategories?: string[];
};

export type CardAdvisorDataset = {
  dataset?: string;
  publisher?: string;
  license?: string;
  asOf?: string;
  version?: string;
  schemaVersion?: number;
  generatedAt?: string;
  cards: CardAdvisorCard[];
};

export function validateCardDataset(value: unknown): CardAdvisorDataset {
  if (!value || typeof value !== "object") throw new Error("CardAdvisor dataset was not an object");
  const data = value as Record<string, unknown>;
  if (data.publisher !== "CardAdvisor" || !Array.isArray(data.cards) || !data.cards.length || typeof data.asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf) || typeof data.version !== "string" || typeof data.license !== "string" || !/(CC\s*BY\s*4\.0|creativecommons\.org\/licenses\/by\/4\.0)/i.test(data.license)) {
    throw new Error("CardAdvisor dataset is missing its publisher, version, date, or card records");
  }
  const seen = new Set<string>();
  for (const row of data.cards as Record<string, unknown>[]) {
    if (typeof row.cardKey !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.cardKey) || typeof row.name !== "string" || !row.name.trim() || typeof row.issuer !== "string" || !row.issuer.trim() || !Array.isArray(row.rewards)) {
      throw new Error("CardAdvisor dataset contains an invalid card row");
    }
    for (const reward of row.rewards as Record<string, unknown>[]) {
      if (!reward || typeof reward.category !== "string" || !reward.category.trim()) throw new Error(`CardAdvisor card ${row.cardKey} has an invalid reward category`);
      for (const field of ["ratePct", "monthlyCapRs", "pointValuePaisa"] as const) {
        const amount = reward[field];
        if (amount != null && (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)) throw new Error(`CardAdvisor card ${row.cardKey} has invalid ${field}`);
      }
    }
    if (seen.has(row.cardKey)) throw new Error(`CardAdvisor dataset repeats card key ${row.cardKey}`);
    seen.add(row.cardKey);
  }
  return data as unknown as CardAdvisorDataset;
}

const cleanTag = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function cardTags(card: CardAdvisorCard): string[] {
  const categoryTags = (card.rewards ?? []).map((reward) => cleanTag(reward.category));
  const perkTags = (card.perks ?? []).map((perk) => perk.perkType ? cleanTag(perk.perkType) : "");
  return [...new Set([...categoryTags, ...perkTags].filter(Boolean))];
}

export const SPENDING_CATEGORIES = [
  ["shopping", "Shopping", ["shopping", "online-shopping", "offline-shopping", "e-commerce", "retail"]],
  ["groceries", "Groceries", ["grocery", "groceries", "supermarket"]],
  ["dining", "Dining and food", ["dining", "restaurants", "food", "food-delivery"]],
  ["travel", "Travel", ["travel", "flights", "hotels", "travel-hotels"]],
  ["fuel", "Fuel", ["fuel", "petrol"]],
  ["utilities", "Utilities", ["utilities", "utility", "utility-bills"]],
  ["entertainment", "Movies and entertainment", ["entertainment", "movies", "movie", "ott-subscriptions"]],
  ["international", "International transactions", ["international", "forex"]],
  ["everyday", "Everyday spending", ["default", "base", "general", "other", "everyday", "all-spend"]],
] as const;

export type SpendByCategory = Record<string, number>;

export type CardEstimate = {
  cardKey: string;
  name: string;
  monthlyRewards: number;
  annualRewards: number;
  annualFee: number | null;
  annualRedemptionFee: number | null;
  firstYearJoiningFee: number | null;
  annualQuantifiableBenefits: number;
  firstYearNet: number | null;
  subsequentYearNet: number | null;
  completeness: "complete" | "partial" | "unavailable";
  breakdown: { category: string; monthlySpend: number; ratePct: number; monthlyReward: number }[];
  limits: string[];
};

const equivalents = new Map<string, string[]>(SPENDING_CATEGORIES.map(([key, , aliases]) => [key, [...aliases].map(cleanTag)]));
const canonicalCategory = (category: string) => {
  const normalized = cleanTag(category);
  return [...equivalents].find(([, aliases]) => aliases.includes(normalized))?.[0] ?? normalized;
};

/**
 * Uses published general rates. Where a category's own rate is tied to named merchants, the card's
 * standard rate is used instead. A published cap is counted as the lowest it could mean.
 */
export function estimateCard(card: CardAdvisorCard, monthlySpend: SpendByCategory, annualQuantifiableBenefits = 0, annualRedemptionFee: number | null = null): CardEstimate {
  const breakdown: CardEstimate["breakdown"] = [];
  const limits: string[] = [];
  let unknown = false;
  const spent = Object.values(monthlySpend).reduce((sum, value) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
  const baseNames = equivalents.get("everyday") ?? [];
  for (const [spendCategory, amount] of Object.entries(monthlySpend)) {
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const spendKey = canonicalCategory(spendCategory);
    const excluded = (card.excludedCategories ?? []).find((item) => canonicalCategory(item) === spendKey);
    if (excluded) {
      limits.push(`${spendCategory}: the issuer-published exclusion excludes this category from rewards.`);
      continue;
    }
    const rules = (card.rewards ?? []).filter((rule) => {
      const ruleKey = canonicalCategory(rule.category);
      return ruleKey === spendKey || (spendKey !== "everyday" && baseNames.includes(cleanTag(rule.category)));
    });
    const specificRules = rules.filter((rule) => canonicalCategory(rule.category) === spendKey);
    const general = (list: CardAdvisorReward[]) => list.filter((rule) => !rule.merchants && rule.ratePct != null && Number.isFinite(rule.ratePct));
    // A category's own rate replaces the standard one; the two are never stacked.
    let usable = general(specificRules.length ? specificRules : rules);
    for (const rule of specificRules) {
      if (rule.merchants) { limits.push(`${rule.category}: the higher rate applies only at ${rule.merchants}, so it is not counted.`); unknown = true; }
    }
    if (!usable.length && specificRules.length) usable = general(rules.filter((rule) => !specificRules.includes(rule)));
    if (!usable.length) {
      limits.push(`${spendCategory}: no general earn rate is published for this spending.`);
      unknown = true;
      continue;
    }
    // "Cap" may mean a limit on spend or on reward; counting it as spend gives the smaller figure.
    const earned = (rule: CardAdvisorReward) => (rule.monthlyCapRs == null ? amount : Math.min(amount, rule.monthlyCapRs)) * rule.ratePct! / 100;
    const reward = [...usable].sort((a, b) => earned(b) - earned(a))[0];
    if (reward.monthlyCapRs != null) {
      limits.push(`${reward.category}: a cap is published without its basis, so this counts the least it could mean.`);
      unknown = true;
    }
    breakdown.push({ category: spendCategory, monthlySpend: amount, ratePct: reward.ratePct!, monthlyReward: earned(reward) });
  }

  const monthlyRewards = breakdown.reduce((sum, row) => sum + row.monthlyReward, 0);
  const annualRewards = monthlyRewards * 12;
  const annualFee = card.annualFeeRs == null ? null : card.annualFeeRs;
  let feeAfterWaiver = annualFee;
  if (annualFee != null && annualFee > 0 && card.feeWaiverSpendRs != null && spent * 12 >= card.feeWaiverSpendRs) {
    limits.push("Annual spend reaches the published fee-waiver threshold, but qualifying-spend rules are not included in the open dataset; the estimate keeps the annual fee charged.");
    unknown = true;
  }
  const joiningFee = card.joiningFeeRs == null ? null : card.joiningFeeRs;
  const feesKnown = feeAfterWaiver != null && joiningFee != null && breakdown.length > 0;
  if (annualFee == null) { limits.push("Annual fee is not published in the source."); unknown = true; }
  if (joiningFee == null) { limits.push("Joining fee is not published in the source."); unknown = true; }
  if (annualRedemptionFee == null) limits.push("No redemption fee is published, so none is taken off.");

  return {
    cardKey: card.cardKey,
    name: card.name,
    monthlyRewards,
    annualRewards,
    annualFee: feeAfterWaiver,
    annualRedemptionFee,
    firstYearJoiningFee: joiningFee,
    annualQuantifiableBenefits: Number.isFinite(annualQuantifiableBenefits) && annualQuantifiableBenefits > 0 ? annualQuantifiableBenefits : 0,
    firstYearNet: feesKnown ? annualRewards - feeAfterWaiver! - joiningFee! - (annualRedemptionFee ?? 0) + Math.max(0, annualQuantifiableBenefits) : null,
    subsequentYearNet: feesKnown ? annualRewards - feeAfterWaiver! - (annualRedemptionFee ?? 0) + Math.max(0, annualQuantifiableBenefits) : null,
    completeness: breakdown.length ? (unknown ? "partial" : "complete") : (unknown ? "unavailable" : "complete"),
    breakdown,
    limits,
  };
}
