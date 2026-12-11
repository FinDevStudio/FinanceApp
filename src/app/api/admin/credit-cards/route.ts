import { fetchAll } from "@/lib/fetch-all";
import { NextRequest, NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const feeTypes = new Set(["joining", "annual", "renewal", "forex_markup", "monthly_apr", "cash_advance", "add_on", "fuel_surcharge", "redemption"]);
const sourceTypes = new Set(["dataset", "issuer_page", "terms_pdf", "fee_schedule", "other"]);
const safeUrl = (value: unknown): value is string => typeof value === "string" && value.length <= 2048 && /^https:\/\//i.test(value);
const numericOrNull = (value: unknown) => value == null || value === "" ? null : typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
const textOrNull = (value: unknown, limit = 4000) => value == null || value === "" ? null : typeof value === "string" && value.length <= limit ? value.trim() || null : undefined;
const dateOrNull = (value: unknown) => value == null || value === "" ? null : typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
const reply = (message: string, status: number) => NextResponse.json({ error: message }, { status });

async function requireAdmin() {
  return (await getViewer())?.isAdmin === true;
}

export async function GET() {
  if (!(await requireAdmin())) return reply("Only an admin can manage credit cards.", 403);
  const db = adminClient();
  const { data: cards, error } = await db.from("credit_cards").select("*").order("issuer").order("name").limit(1000);
  if (error) return reply("Credit card records could not be loaded.", 500);
  const ids = (cards ?? []).map((card) => card.id);
  // Read in pages: the database stops at 1,000 rows a request.
  const rows = (table: string, order = "id", ascending = true) =>
    fetchAll<any>((from, to) => db.from(table).select("*").in("card_id", ids).order(order, { ascending }).order("card_id").range(from, to))
      .then((data) => ({ data, error: null as unknown }), (error: unknown) => ({ data: null as any[] | null, error }));
  const [fees, rewards, benefits, exclusions, sources, eligibility, lounge, changes] = await Promise.all([
    rows("credit_card_fees"), rows("credit_card_rewards"), rows("credit_card_benefits"), rows("credit_card_exclusions"),
    rows("credit_card_sources", "fetched_at", false), rows("credit_card_eligibility", "card_id"), rows("credit_card_lounge_access", "card_id"),
    rows("credit_card_change_history", "effective_date", false),
  ]);
  if ([fees, rewards, benefits, exclusions, sources, eligibility, lounge, changes].some((result) => result.error)) return reply("Credit card research details could not be loaded.", 500);
  return NextResponse.json({ cards: (cards ?? []).map((card) => ({ ...card, fees: fees.data?.filter((x) => x.card_id === card.id) ?? [], rewards: rewards.data?.filter((x) => x.card_id === card.id) ?? [], benefits: benefits.data?.filter((x) => x.card_id === card.id) ?? [], exclusions: exclusions.data?.filter((x) => x.card_id === card.id) ?? [], sources: sources.data?.filter((x) => x.card_id === card.id) ?? [], eligibility: eligibility.data?.find((x) => x.card_id === card.id) ?? null, lounge: lounge.data?.find((x) => x.card_id === card.id) ?? null, changes: changes.data?.filter((x) => x.card_id === card.id) ?? [] })) });
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return reply("Only an admin can manage credit cards.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.card_key !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.card_key) || typeof body.name !== "string" || !body.name.trim() || typeof body.issuer !== "string" || !body.issuer.trim()) return reply("A valid slug, card name and issuer are required.", 400);
  const db = adminClient();
  const { data, error } = await db.from("credit_cards").insert({ card_key: body.card_key, name: body.name.trim().slice(0, 160), issuer: body.issuer.trim().slice(0, 120), network: textOrNull(body.network, 60), tier: textOrNull(body.tier, 60), availability: "UNKNOWN", verification_status: "aggregated", is_published: false, official_url: null, image_url: null, description: null }).select("id,card_key").single();
  if (error) return reply(error.code === "23505" ? "That card slug already exists." : "The card could not be created.", error.code === "23505" ? 409 : 500);
  return NextResponse.json({ card: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) return reply("Only an admin can manage credit cards.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.id !== "string") return reply("A card id is required.", 400);
  const db = adminClient();
  const master: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const key of ["name", "issuer", "network", "tier", "availability", "official_url", "image_url", "description", "is_published", "is_featured", "is_popular", "verification_status", "last_verified_at"]) {
    if (!(key in body)) continue;
    if (key === "name" || key === "issuer") { const value = textOrNull(body[key], 160); if (!value) return reply(`${key} cannot be empty.`, 400); master[key] = value; }
    else if (key === "official_url" || key === "image_url") { if (body[key] == null || body[key] === "") master[key] = null; else if (safeUrl(body[key])) master[key] = body[key]; else return reply(`${key} must use HTTPS.`, 400); }
    else if (key === "description") { const value = textOrNull(body[key], 6000); if (value === undefined) return reply("Description is too long.", 400); master[key] = value; }
    else if (["is_published", "is_featured", "is_popular"].includes(key)) { if (typeof body[key] !== "boolean") return reply(`${key} must be true or false.`, 400); master[key] = body[key]; }
    else if (key === "last_verified_at") { if (body[key] != null && (typeof body[key] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body[key]))) return reply("last_verified_at must be a date.", 400); master[key] = body[key] || null; }
    else if (key === "verification_status") { if (!["aggregated", "issuer_verified", "stale", "discontinued"].includes(String(body[key]))) return reply("Unknown verification status.", 400); master[key] = body[key]; }
    else if (key === "availability") { if (!["OPEN", "PAUSED", "INVITE_ONLY", "CLOSED", "UNKNOWN"].includes(String(body[key]))) return reply("Unknown availability value.", 400); master[key] = body[key]; }
    else master[key] = textOrNull(body[key], 80);
  }

  const { data: existing, error: existingError } = await db.from("credit_cards").select("id").eq("id", body.id).maybeSingle();
  if (existingError || !existing) return reply("Card not found.", 404);
  const sourcesInput = Array.isArray(body.sources) ? body.sources as Record<string, unknown>[] : [];
  const sourceIds: string[] = [];
  for (const source of sourcesInput) {
    const title = textOrNull(source.title, 240), sourceName = textOrNull(source.source_name, 120);
    if (!title || !sourceName || !safeUrl(source.source_url) || !sourceTypes.has(String(source.source_type))) return reply("Each source needs a title, name, HTTPS URL and valid source type.", 400);
    const verifiedAt = dateOrNull(source.verified_at);
    const effectiveDate = dateOrNull(source.effective_date);
    if (verifiedAt === undefined || effectiveDate === undefined) return reply("Source dates must use YYYY-MM-DD or be blank.", 400);
    const sourceStatus = verifiedAt && ["issuer_page", "terms_pdf", "fee_schedule"].includes(String(source.source_type)) ? "issuer_verified" : "aggregated";
    const saved = await db.from("credit_card_sources").upsert({ card_id: body.id, source_name: sourceName, source_type: source.source_type, title, source_url: source.source_url, fetched_at: new Date().toISOString(), effective_date: effectiveDate, verified_at: verifiedAt, verification_status: sourceStatus, content_hash: null }, { onConflict: "card_id,source_url" }).select("id,source_type,verification_status").single();
    if (saved.error) return reply("A source reference could not be saved.", 500);
    if (saved.data.verification_status === "issuer_verified" && ["issuer_page", "terms_pdf", "fee_schedule"].includes(saved.data.source_type)) sourceIds.push(saved.data.id);
  }
  if (master.verification_status === "issuer_verified") {
    const hasVerifiedSource = sourceIds.length > 0 || (await db.from("credit_card_sources").select("id").eq("card_id", body.id).in("source_type", ["issuer_page", "terms_pdf", "fee_schedule"]).eq("verification_status", "issuer_verified").limit(1)).data?.length;
    const existingCard = await db.from("credit_cards").select("last_verified_at").eq("id", body.id).maybeSingle();
    if (!master.last_verified_at && !body.last_verified_at && !existingCard.data?.last_verified_at) return reply("Add the issuer verification date before marking this card verified.", 400);
    if (!hasVerifiedSource) return reply("Attach an issuer page, terms document or fee schedule before marking this card verified.", 400);
  }
  if (master.verification_status === "discontinued") { master.availability = "CLOSED"; master.is_published = true; }

  const { error: updateError } = await db.from("credit_cards").update(master).eq("id", body.id);
  if (updateError) return reply("The card details could not be saved.", 500);

  const feeRows = Array.isArray(body.fees) ? body.fees as Record<string, unknown>[] : null;
  if (feeRows) {
    const rows = [];
    for (const fee of feeRows) {
      if (!feeTypes.has(String(fee.fee_type))) return reply("Unknown fee type.", 400);
      const amount = numericOrNull(fee.amount), waiver = numericOrNull(fee.waiver_spend);
      const conditions = textOrNull(fee.conditions, 2000);
      if (amount === undefined || waiver === undefined || conditions === undefined) return reply("Fee values must be non-negative numbers or blank, and conditions must be under 2,000 characters.", 400);
      rows.push({ card_id: body.id, fee_type: fee.fee_type, amount, unit: fee.unit === "PCT" ? "PCT" : "INR", frequency: textOrNull(fee.frequency, 80), tax_inclusive: typeof fee.tax_inclusive === "boolean" ? fee.tax_inclusive : null, waiver_spend: waiver, waiver_period: textOrNull(fee.waiver_period, 80), conditions, source_id: sourceIds.at(-1) ?? null, is_editorial: true, updated_at: new Date().toISOString() });
    }
    const removed = await db.from("credit_card_fees").delete().eq("card_id", body.id);
    if (removed.error) return reply("Existing fees could not be replaced.", 500);
    if (rows.length) { const saved = await db.from("credit_card_fees").insert(rows); if (saved.error) return reply("Fee details could not be saved.", 500); }
  }

  for (const [key, table] of [["rewards", "credit_card_rewards"], ["benefits", "credit_card_benefits"], ["exclusions", "credit_card_exclusions"]] as const) {
    if (!Array.isArray(body[key])) continue;
    const input = body[key] as Record<string, unknown>[];
    const rows: Record<string, unknown>[] = [];
    for (const item of input) {
      if (key === "rewards") {
        const category = textOrNull(item.category, 120), rate = numericOrNull(item.effective_rate_pct), points = numericOrNull(item.point_value_paisa), cap = numericOrNull(item.cap_amount_rs), min = numericOrNull(item.minimum_transaction_rs);
        if (!category || rate === undefined || points === undefined || cap === undefined || min === undefined) return reply("Reward rows need a category and valid non-negative numeric fields or blanks.", 400);
        rows.push({ card_id: body.id, category, reward_type: textOrNull(item.reward_type, 80), effective_rate_pct: rate, point_value_paisa: points, cap_amount_rs: cap, cap_period: textOrNull(item.cap_period, 80), cap_basis: textOrNull(item.cap_basis, 80), merchant_scope: textOrNull(item.merchant_scope, 400), minimum_transaction_rs: min, conditions: textOrNull(item.conditions, 2000), source_id: sourceIds.at(-1) ?? null, is_editorial: true });
      } else if (key === "benefits") {
        const title = textOrNull(item.title, 200), amount = numericOrNull(item.quantifiable_value);
        if (!title || amount === undefined) return reply("Benefit rows need a title and valid quantifiable value or blank.", 400);
        rows.push({ card_id: body.id, benefit_type: textOrNull(item.benefit_type, 100) ?? "other", title, details: textOrNull(item.details, 2000), quantifiable_value: amount, value_unit: textOrNull(item.value_unit, 60), period: textOrNull(item.period, 80), conditions: textOrNull(item.conditions, 2000), source_id: sourceIds.at(-1) ?? null, is_editorial: true });
      } else {
        const category = textOrNull(item.category, 120);
        if (!category) return reply("Exclusion rows need a category.", 400);
        rows.push({ card_id: body.id, category, details: textOrNull(item.details, 2000), source_id: sourceIds.at(-1) ?? null, is_editorial: true });
      }
    }
    const removed = await db.from(table).delete().eq("card_id", body.id);
    if (removed.error) return reply(`Existing ${key} could not be replaced.`, 500);
    if (rows.length) { const saved = await db.from(table).insert(rows); if (saved.error) return reply(`${key} could not be saved.`, 500); }
  }

  if (body.eligibility && typeof body.eligibility === "object") {
    const item = body.eligibility as Record<string, unknown>;
    const income = numericOrNull(item.min_income_monthly), minAge = numericOrNull(item.min_age_years), maxAge = numericOrNull(item.max_age_years);
    if ([income, minAge, maxAge].includes(undefined)) return reply("Eligibility numbers must be non-negative or blank.", 400);
    const { error } = await db.from("credit_card_eligibility").upsert({ card_id: body.id, min_income_monthly: income, min_age_years: minAge, max_age_years: maxAge, employment_types: Array.isArray(item.employment_types) ? item.employment_types.filter((x) => typeof x === "string").slice(0, 20) : null, requirements: textOrNull(item.requirements, 2000), source_id: sourceIds.at(-1) ?? null, is_editorial: true, updated_at: new Date().toISOString() }, { onConflict: "card_id" });
    if (error) return reply("Eligibility information could not be saved.", 500);
  }
  if (body.lounge && typeof body.lounge === "object") {
    const item = body.lounge as Record<string, unknown>;
    const numericFields = ["domestic_visits_year", "domestic_per_quarter", "international_visits_year", "international_per_quarter", "railway_visits_year", "railway_per_quarter", "spend_gate_amount_rs", "guest_visits_year", "extra_visit_charge"] as const;
    const numbers: Record<string, number | null> = {};
    for (const field of numericFields) { const parsed = numericOrNull(item[field]); if (parsed === undefined) return reply(`Lounge field ${field} must be a non-negative number or blank.`, 400); numbers[field] = parsed; }
    const boolFields = ["domestic_present", "domestic_unlimited", "international_present", "international_unlimited", "railway_present", "spend_gate_tiered", "membership_only", "guests_chargeable"] as const;
    const booleans: Record<string, boolean | null> = {};
    for (const field of boolFields) { if (item[field] != null && typeof item[field] !== "boolean") return reply(`Lounge field ${field} must be true, false or blank.`, 400); booleans[field] = typeof item[field] === "boolean" ? item[field] as boolean : null; }
    const textFields = ["spend_gate", "spend_gate_window", "spend_gate_scope", "cardholders", "programmes", "guest_rules"] as const;
    const texts: Record<string, string | null> = {};
    for (const field of textFields) { const parsed = textOrNull(item[field], 500); if (parsed === undefined) return reply(`Lounge field ${field} is too long.`, 400); texts[field] = parsed; }
    const upcoming = dateOrNull(item.upcoming_change_from);
    if (upcoming === undefined) return reply("upcoming_change_from must use YYYY-MM-DD or be blank.", 400);
    const { error } = await db.from("credit_card_lounge_access").upsert({ card_id: body.id, ...numbers, ...booleans, ...texts, upcoming_change_from: upcoming, source_id: sourceIds.at(-1) ?? null, is_editorial: true, updated_at: new Date().toISOString() }, { onConflict: "card_id" });
    if (error) return reply("Lounge access details could not be saved.", 500);
  }
  return NextResponse.json({ ok: true });
}
