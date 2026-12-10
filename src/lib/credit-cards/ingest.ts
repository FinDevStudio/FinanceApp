import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cardTags, type CardAdvisorCard, type CardAdvisorDataset, validateCardDataset } from "./core";

const CARD_DATA = "https://cardadvisor.in/data/cards.json";
const CHANGE_DATA = "https://cardadvisor.in/data/changes.json";
const LOUNGE_DATA = "https://cardadvisor.in/data/lounges.json";
const UA = "Fundscope Credit Card Research (https://fundscope.in; contact the site administrator)";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const numberOrNull = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const textOrNull = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause;
  if (cause && typeof cause === "object") {
    const detail = cause as { message?: unknown; code?: unknown };
    return `${error.message}${detail.code ? ` (${String(detail.code)})` : ""}${detail.message ? `: ${String(detail.message)}` : ""}`;
  }
  return error.message;
}
function postgresDate(value: unknown) {
  const text = textOrNull(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`;
  if (/^\d{4}$/.test(text)) return `${text}-01-01`;
  throw new Error(`CardAdvisor returned an unsupported announced date: ${text}`);
}

async function readDataset<T>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new Error(`Timed out fetching CardAdvisor dataset: ${url}`);
    throw new Error(`Could not fetch CardAdvisor dataset ${new URL(url).pathname}: ${describeError(error)}`);
  }
  if (!response.ok) throw new Error(`CardAdvisor dataset returned HTTP ${response.status}: ${url}`);
  return response.json() as Promise<T>;
}

type DatasetMeta = { publisher?: string; version?: string; asOf?: string; generatedAt?: string };

function findRows(value: unknown, requiredKey: string): Record<string, unknown>[] | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    if (value.length && value.every((row) => row && typeof row === "object" && !Array.isArray(row) && requiredKey in row)) return value as Record<string, unknown>[];
    for (const child of value) { const found = findRows(child, requiredKey); if (found) return found; }
    return null;
  }
  for (const child of Object.values(value)) { const found = findRows(child, requiredKey); if (found) return found; }
  return null;
}

function validMeta(value: unknown, label: string): DatasetMeta {
  if (!value || typeof value !== "object") throw new Error(`${label} dataset response is invalid`);
  const meta = value as DatasetMeta;
  if (meta.publisher !== "CardAdvisor" || !meta.version || !meta.asOf || !/^\d{4}-\d{2}-\d{2}$/.test(meta.asOf)) throw new Error(`${label} dataset is missing publisher or release metadata`);
  return meta;
}

async function sourceRow(db: SupabaseClient, cardId: string, fields: { source_name: string; source_type: string; title: string; source_url: string; fetched_at: string; effective_date: string | null; verified_at: string | null; verification_status: string; content_hash: string }) {
  const { data, error } = await db.from("credit_card_sources").upsert({ card_id: cardId, ...fields }, { onConflict: "card_id,source_url" }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

function feeRows(cardId: string, sourceId: string, card: CardAdvisorCard) {
  const rows = [
    ["joining", card.joiningFeeRs, "once"],
    ["annual", card.annualFeeRs, "yearly"],
    ["forex_markup", card.forexMarkupPct, "percent"],
    ["monthly_apr", card.aprMonthlyPct, "percent_monthly"],
  ] as const;
  return rows.map(([fee_type, amount, frequency]) => ({ card_id: cardId, fee_type, amount: numberOrNull(amount), unit: frequency.startsWith("percent") || frequency === "percent" ? "PCT" : "INR", frequency, tax_inclusive: null, waiver_spend: fee_type === "annual" ? numberOrNull(card.feeWaiverSpendRs) : null, waiver_period: fee_type === "annual" && card.feeWaiverSpendRs != null ? "annual" : null, conditions: null, source_id: sourceId, updated_at: new Date().toISOString() }));
}

async function replaceSourceRows(db: SupabaseClient, table: string, sourceId: string, rows: Record<string, unknown>[]) {
  const removed = await db.from(table).delete().eq("source_id", sourceId).eq("is_editorial", false);
  if (removed.error) throw removed.error;
  if (!rows.length) return;
  const inserted = await db.from(table).insert(rows);
  if (inserted.error) throw inserted.error;
}

async function mapInBatches<T>(items: T[], batchSize: number, stage: string, run: (item: T) => Promise<void>) {
  for (let index = 0; index < items.length; index += batchSize) {
    try { await Promise.all(items.slice(index, index + batchSize).map(run)); }
    catch (error) { throw new Error(`${stage} failed: ${describeError(error)}`); }
  }
}

async function persistCard(db: SupabaseClient, card: CardAdvisorCard, meta: DatasetMeta, now: string, old: Record<string, unknown> | undefined, protectedEligibility: Set<string>) {
  const oldAsOf = typeof old?.provider_as_of === "string" ? old.provider_as_of : null;
  if (oldAsOf && oldAsOf > meta.asOf!) return { saved: false, skipped: "older_snapshot" };
  if (old?.verification_status === "issuer_verified" || old?.verification_status === "stale" || old?.verification_status === "discontinued" || old?.is_published === false) {
    return { saved: false, skipped: "curated_record_preserved" };
  }

  const master = {
    card_key: card.cardKey,
    name: card.name,
    issuer: card.issuer,
    network: textOrNull(card.network),
    tier: textOrNull(card.tier),
    category_tags: cardTags(card),
    availability: ["OPEN", "PAUSED", "INVITE_ONLY", "CLOSED"].includes(String(card.availability)) ? card.availability : "UNKNOWN",
    lifetime_free: typeof card.lifetimeFree === "boolean" ? card.lifetimeFree : null,
    is_published: true,
    verification_status: "aggregated",
    cardadvisor_url: card.url ?? `https://cardadvisor.in/cards/${encodeURIComponent(card.cardKey)}`,
    provider_changed_at: textOrNull(card.lastVerified),
    provider_as_of: meta.asOf,
    dataset_version: meta.version,
    source_fetched_at: now,
    updated_at: now,
  };
  const savedCard = old
    ? await db.from("credit_cards").update(master).eq("id", old.id).select("id").single()
    : await db.from("credit_cards").insert(master).select("id").single();
  if (savedCard.error) throw savedCard.error;
  const id = savedCard.data.id as string;
  const sourceId = await sourceRow(db, id, { source_name: "CardAdvisor", source_type: "dataset", title: "India Credit Card Facts dataset", source_url: "https://cardadvisor.in/data", fetched_at: now, effective_date: meta.asOf!, verified_at: null, verification_status: "aggregated", content_hash: hash(card) });
  const cardPageUrl = typeof master.cardadvisor_url === "string" ? master.cardadvisor_url : `https://cardadvisor.in/cards/${encodeURIComponent(card.cardKey)}`;
  await sourceRow(db, id, { source_name: "CardAdvisor", source_type: "other", title: `${card.name} on CardAdvisor`, source_url: cardPageUrl, fetched_at: now, effective_date: meta.asOf!, verified_at: null, verification_status: "aggregated", content_hash: hash(card) });

  await replaceSourceRows(db, "credit_card_fees", sourceId, feeRows(id, sourceId, card));
  const rewards = (card.rewards ?? []).map((reward) => ({ card_id: id, category: String(reward.category), reward_type: textOrNull(reward.rewardType), effective_rate_pct: numberOrNull(reward.ratePct), point_value_paisa: numberOrNull(reward.pointValuePaisa), cap_amount_rs: numberOrNull(reward.monthlyCapRs), cap_period: reward.monthlyCapRs == null ? null : "monthly", cap_basis: reward.monthlyCapRs == null ? null : "unknown", merchant_scope: textOrNull(reward.merchants), minimum_transaction_rs: null, conditions: null, source_id: sourceId, updated_at: now }));
  await replaceSourceRows(db, "credit_card_rewards", sourceId, rewards);
  const benefits = (card.perks ?? []).flatMap((perk) => typeof perk.perkType === "string" ? [{ card_id: id, benefit_type: perk.perkType.toLowerCase(), title: perk.perkType.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()), details: null, quantifiable_value: null, value_unit: null, period: null, conditions: null, source_id: sourceId, updated_at: now }] : []);
  await replaceSourceRows(db, "credit_card_benefits", sourceId, benefits);

  if (!protectedEligibility.has(id)) {
    const eligibility = await db.from("credit_card_eligibility").upsert({ card_id: id, min_income_monthly: numberOrNull(card.minSalaryRs), min_age_years: numberOrNull(card.minAgeYears), max_age_years: numberOrNull(card.maxAgeYears), employment_types: null, requirements: null, source_id: sourceId, updated_at: now }, { onConflict: "card_id" });
    if (eligibility.error) throw eligibility.error;
  }
  const snapshot = await db.from("credit_card_external_snapshots").upsert({ source_name: "CardAdvisor", card_id: id, card_key: card.cardKey, dataset_version: meta.version!, as_of: meta.asOf, fetched_at: now, content_hash: hash(card), payload: card }, { onConflict: "source_name,card_key,content_hash", ignoreDuplicates: true });
  if (snapshot.error) throw snapshot.error;
  return { saved: true, cardId: id };
}

export async function importCreditCards(db: SupabaseClient, dry = false) {
  const [rawCards, rawLounge, rawChanges] = await Promise.all([readDataset<unknown>(CARD_DATA), readDataset<Record<string, unknown>>(LOUNGE_DATA), readDataset<Record<string, unknown>>(CHANGE_DATA)]);
  const dataset = validateCardDataset(rawCards);
  const loungeMeta = validMeta(rawLounge, "Lounge entitlements");
  const changesMeta = validMeta(rawChanges, "Change history");
  const loungeRows = findRows(rawLounge, "cardKey");
  const changeRows = findRows(rawChanges, "title");
  if (!loungeRows || !changeRows || !loungeRows.length || !changeRows.length) throw new Error("CardAdvisor lounge or change dataset has an unexpected row structure");
  const now = new Date().toISOString();
  let existingResult;
  try { existingResult = await db.from("credit_cards").select("id,card_key,provider_as_of,verification_status,is_published"); }
  catch (error) { throw new Error(`Supabase could not read existing credit cards: ${describeError(error)}`); }
  if (existingResult.error) throw existingResult.error;
  const existing = new Map((existingResult.data ?? []).map((row) => [row.card_key, row as Record<string, unknown>]));
  const [editorialEligibility, editorialLounges] = await Promise.all([
    db.from("credit_card_eligibility").select("card_id").eq("is_editorial", true),
    db.from("credit_card_lounge_access").select("card_id").eq("is_editorial", true),
  ]);
  if (editorialEligibility.error || editorialLounges.error) throw editorialEligibility.error ?? editorialLounges.error;
  const protectedEligibility = new Set((editorialEligibility.data ?? []).map((row) => row.card_id));
  const protectedLounges = new Set((editorialLounges.data ?? []).map((row) => row.card_id));
  const cardIds = new Map<string, string>([...existing].flatMap(([key, row]) => typeof row.id === "string" ? [[key, row.id] as [string, string]] : []));
  const cards = dataset.cards;
  if (cards.length < 100 || cards.length !== Number((rawCards as CardAdvisorDataset).cards.length)) throw new Error(`CardAdvisor returned an unexpectedly small card catalogue (${cards.length}); no records were changed`);
  if (dry) return { seen: cards.length, written: 0, source: "CardAdvisor (CC BY 4.0)", asOf: dataset.asOf, version: dataset.version, loungeAsOf: loungeMeta.asOf, changesAsOf: changesMeta.asOf, dry: true };

  let written = 0, preserved = 0, older = 0;
  await mapInBatches(cards, 4, "Supabase credit-card record writes", async (card) => {
    const result = await persistCard(db, card, dataset, now, existing.get(card.cardKey), protectedEligibility);
    if (result.saved) { written++; cardIds.set(card.cardKey, result.cardId!); }
    else if (result.skipped === "older_snapshot") older++;
    else preserved++;
  });

  let loungesWritten = 0;
  await mapInBatches(loungeRows, 4, "Supabase lounge-access writes", async (lounge) => {
    const cardKey = String(lounge.cardKey);
    const card = existing.get(cardKey);
    const cardId = cardIds.get(cardKey);
    if (!cardId || protectedLounges.has(cardId) || card?.verification_status === "issuer_verified" || card?.verification_status === "stale" || card?.verification_status === "discontinued") return;
    const loungeSource = await sourceRow(db, cardId, { source_name: "CardAdvisor", source_type: "dataset", title: "India Credit Card Lounge Entitlements dataset", source_url: "https://cardadvisor.in/data/lounges.json", fetched_at: now, effective_date: loungeMeta.asOf as string, verified_at: null, verification_status: "aggregated", content_hash: hash(lounge) });
    const payload = {
      card_id: cardId,
      domestic_present: typeof lounge.domesticPresent === "boolean" ? lounge.domesticPresent : null,
      domestic_visits_year: numberOrNull(lounge.domesticVisitsPerYear),
      domestic_per_quarter: numberOrNull(lounge.domesticPerQuarter),
      domestic_unlimited: typeof lounge.domesticUnlimited === "boolean" ? lounge.domesticUnlimited : null,
      international_present: typeof lounge.internationalPresent === "boolean" ? lounge.internationalPresent : null,
      international_visits_year: numberOrNull(lounge.internationalVisitsPerYear),
      international_per_quarter: numberOrNull(lounge.internationalPerQuarter),
      international_unlimited: typeof lounge.internationalUnlimited === "boolean" ? lounge.internationalUnlimited : null,
      railway_present: typeof lounge.railwayPresent === "boolean" ? lounge.railwayPresent : null,
      railway_visits_year: numberOrNull(lounge.railwayVisitsPerYear),
      railway_per_quarter: numberOrNull(lounge.railwayPerQuarter),
      spend_gate: textOrNull(lounge.spendGate),
      spend_gate_amount_rs: numberOrNull(lounge.spendGateAmountRs),
      spend_gate_window: textOrNull(lounge.spendGateWindow),
      spend_gate_scope: textOrNull(lounge.spendGateScope),
      spend_gate_tiered: typeof lounge.spendGateTiered === "boolean" ? lounge.spendGateTiered : null,
      membership_only: typeof lounge.membershipOnly === "boolean" ? lounge.membershipOnly : null,
      guest_visits_year: numberOrNull(lounge.guestVisitsPerYear),
      guests_chargeable: typeof lounge.guestsChargeable === "boolean" ? lounge.guestsChargeable : null,
      extra_visit_charge: numberOrNull(lounge.extraVisitCharge),
      cardholders: textOrNull(lounge.cardholders),
      guest_rules: textOrNull(lounge.guestRules),
      programmes: textOrNull(lounge.programmes),
      upcoming_change_from: textOrNull(lounge.upcomingChangeFrom),
      source_id: loungeSource,
      is_editorial: false,
      updated_at: now,
    };
    const saved = await db.from("credit_card_lounge_access").upsert(payload, { onConflict: "card_id" });
    if (saved.error) throw saved.error;
    loungesWritten++;
  });

  const historyRows: Record<string, unknown>[] = [];
  for (const change of changeRows) {
    const cardId = cardIds.get(String(change.cardKey));
    if (!cardId || !change.title) continue;
    const eventId = textOrNull(change.eventId) ?? textOrNull(change.id) ?? hash({ cardKey: change.cardKey, date: change.date, title: change.title });
    historyRows.push({ card_id: cardId, provider_event_id: eventId, effective_date: textOrNull(change.date), announced_date: postgresDate(change.announced), change_type: textOrNull(change.type), direction: textOrNull(change.direction), title: String(change.title), before_value: change.before ?? null, after_value: change.after ?? null, verification_tier: textOrNull(change.verificationTier), verification_url: textOrNull(change.verificationUrl), source_name: "CardAdvisor", detected_at: now });
  }
  for (let index = 0; index < historyRows.length; index += 250) {
    let saved;
    try { saved = await db.from("credit_card_change_history").upsert(historyRows.slice(index, index + 250), { onConflict: "card_id,provider_event_id", ignoreDuplicates: true }); }
    catch (error) { throw new Error(`Supabase change-history batch ${Math.floor(index / 250) + 1} failed: ${describeError(error)}`); }
    if (saved.error) throw saved.error;
  }
  const changesWritten = historyRows.length;

  return { seen: cards.length, written, preserved, skippedOlder: older, loungesSeen: loungeRows.length, loungesWritten, changesSeen: changeRows.length, changesWritten, source: "CardAdvisor (CC BY 4.0)", asOf: dataset.asOf, version: dataset.version, loungeAsOf: loungeMeta.asOf, changesAsOf: changesMeta.asOf };
}


