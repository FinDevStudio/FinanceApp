/** Maps ipoalerts.in objects to our table, and works out where each IPO is in its life. */
export type IpoApiItem = {
  id?: string;
  name?: string;
  symbol?: string;
  type?: string;
  startDate?: string | null;
  endDate?: string | null;
  listingDate?: string | null;
  priceRange?: string | null;
  minQty?: number | null;
  minAmount?: number | null;
  issueSize?: string | null;
  infoUrl?: string | null;
  nseInfoUrl?: string | null;
  schedule?: { date?: string; event?: string }[] | null;
  subscription?: { timesSubscribed?: number | null; updatedAt?: string | null } | null;
  isin?: string | null; faceValue?: number | null; issueSizeValue?: number | null; registrar?: string | null;
  issueStatus?: string | null; exchange?: "NSE" | "BSE"; listingConfirmedAt?: string | null;
  sourceUrl?: string | null; nseSymbol?: string | null; bseScripCode?: string | null;
  sourcePayload?: Record<string, unknown> | null;
  subscriptionCategories?: { category: string; bidQuantity?: number | null; offeredQuantity?: number | null; multiple?: number | null; applications?: number | null }[] | null;
};

export type IpoRow = {
  external_id: string;
  name: string;
  symbol: string | null;
  kind: "Mainboard" | "SME";
  open_date: string | null;
  close_date: string | null;
  allotment_date: string | null;
  listing_date: string | null;
  price_min: number | null;
  price_max: number | null;
  lot_size: number | null;
  min_amount: number | null;
  issue_size: string | null;
  info_url: string | null;
  source: string;
  canonical_key?: string | null; isin?: string | null; nse_symbol?: string | null; bse_scrip_code?: string | null;
  issue_type?: string | null; issue_status?: string | null; listing_confirmed_at?: string | null; face_value?: number | null;
  latest_source_at?: string; source_status?: "fresh" | "partial" | "failed" | "stale" | "unknown";
  sub_total?: number; sub_qib?: number; sub_nii?: number; sub_retail?: number;
  sub_updated_at?: string;
};

const date = (value: string | null | undefined) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);
const webLink = (value: string | null | undefined) => (value && /^https:\/\//i.test(value) ? value : null);

export function priceBand(text: string | null | undefined): [number | null, number | null] {
  const numbers = (text ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  if (!numbers.length) return [null, null];
  return [Math.min(...numbers), Math.max(...numbers)];
}

export function fromApi(item: IpoApiItem): IpoRow | null {
  if ((!item.id && !item.name) || !item.name || item.type === "DEBT") return null;
  const [low, high] = priceBand(item.priceRange);
  const row: IpoRow = {
    external_id: item.id ?? `${item.exchange ?? "issue"}:${item.symbol ?? item.name}:${date(item.startDate) ?? "undated"}`,
    name: item.name,
    symbol: item.symbol ?? null,
    kind: item.type === "SME" ? "SME" : "Mainboard",
    open_date: date(item.startDate),
    close_date: date(item.endDate),
    allotment_date: date(item.schedule?.find((s) => /allot/i.test(s.event ?? ""))?.date),
    listing_date: date(item.listingDate),
    price_min: low,
    price_max: high,
    lot_size: item.minQty ?? null,
    min_amount: item.minAmount ?? (item.minQty != null && low != null && item.minQty > 0 && low > 0 ? item.minQty * low : null),
    issue_size: item.issueSize ?? null,
    info_url: webLink(item.infoUrl) ?? webLink(item.nseInfoUrl),
    source: item.exchange ?? "ipoalerts",
    canonical_key: canonicalIpoKey({ isin: item.isin, name: item.name, open_date: date(item.startDate) }),
    isin: item.isin ?? null,
    nse_symbol: item.nseSymbol ?? (item.exchange === "NSE" ? item.symbol ?? null : null),
    bse_scrip_code: item.bseScripCode ?? (item.exchange === "BSE" ? item.symbol ?? null : null),
    issue_type: item.type ?? "EQUITY",
    issue_status: item.issueStatus ?? "active",
    listing_confirmed_at: item.listingConfirmedAt ?? null,
    face_value: finite(item.faceValue),
    latest_source_at: new Date().toISOString(),
    source_status: "fresh",
  };
  // Only set when present, so a missing figure never wipes a saved one.
  if (typeof item.subscription?.timesSubscribed === "number") {
    row.sub_total = item.subscription.timesSubscribed;
    row.sub_updated_at = item.subscription.updatedAt ?? new Date().toISOString();
  }
  for (const entry of item.subscriptionCategories ?? []) {
    const category = entry.category.toLowerCase();
    if (entry.multiple == null) continue;
    if (/overall|total/.test(category)) row.sub_total = entry.multiple;
    else if (/nii|nib|non.institution|hni/.test(category)) row.sub_nii = entry.multiple;
    else if (/qib|qualified institutional/.test(category)) row.sub_qib = entry.multiple;
    else if (/retail|individual/.test(category)) row.sub_retail = entry.multiple;
    row.sub_updated_at = new Date().toISOString();
  }
  return row;
}

function finite(value: unknown): number | null { const n = Number(value); return value !== null && value !== undefined && value !== "" && Number.isFinite(n) ? n : null; }

export type IpoStage = "open" | "upcoming" | "closed" | "awaiting_listing" | "recently_listed" | "historical" | "cancelled" | "withdrawn";

/** Dates are compared as Indian calendar days. */
export const indiaToday = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export function stage(ipo: { open_date: string | null; close_date: string | null; allotment_date?: string | null; listing_date: string | null; listing_confirmed_at?: string | null; issue_status?: string | null; listing_price?: number | null }, today = indiaToday()): IpoStage {
  const issueStatus = ipo.issue_status?.toLowerCase();
  if (issueStatus === "withdrawn") return "withdrawn";
  if (issueStatus === "cancelled") return "cancelled";
  // An expected listing date is not proof that exchange trading began; a listing price on or after it is.
  const traded = ipo.listing_price != null && Boolean(ipo.listing_date && ipo.listing_date <= today);
  if (ipo.listing_confirmed_at || traded) {
    const effective = ipo.listing_date && ipo.listing_date <= today ? ipo.listing_date : ipo.listing_confirmed_at!.slice(0,10);
    const age = Math.floor((Date.parse(today) - Date.parse(effective)) / 86_400_000);
    return age >= 0 && age <= 30 ? "recently_listed" : "historical";
  }
  if (ipo.close_date && ipo.close_date < today) {
    if ((ipo.allotment_date && ipo.allotment_date <= today) || (ipo.listing_date && ipo.listing_date <= today)) return "awaiting_listing";
    return "closed";
  }
  if (ipo.open_date && ipo.open_date <= today && (!ipo.close_date || today <= ipo.close_date)) return "open";
  return "upcoming";
}

/** Stable cross-exchange key: ISIN when published, otherwise normalized name
 * plus opening date. The fallback is deliberately conservative. */
export function canonicalIpoKey(input: { isin?: string | null; name: string; open_date?: string | null }) {
  const isin = input.isin?.trim().toUpperCase();
  if (isin && /^IN[A-Z0-9]{10}$/.test(isin)) return `isin:${isin}`;
  const name = input.name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return name && input.open_date ? `issue:${name}:${input.open_date}` : null;
}

export function daysUntil(day: string, today = indiaToday()) {
  return Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
}
