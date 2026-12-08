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
  source: "ipoalerts";
  sub_total?: number;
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
  if (!item.id || !item.name || item.type === "DEBT") return null;
  const [low, high] = priceBand(item.priceRange);
  const row: IpoRow = {
    external_id: item.id,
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
    min_amount: item.minAmount ?? null,
    issue_size: item.issueSize ?? null,
    info_url: webLink(item.infoUrl) ?? webLink(item.nseInfoUrl),
    source: "ipoalerts",
  };
  // Only set when present, so a missing figure never wipes a saved one.
  if (typeof item.subscription?.timesSubscribed === "number") {
    row.sub_total = item.subscription.timesSubscribed;
    row.sub_updated_at = item.subscription.updatedAt ?? new Date().toISOString();
  }
  return row;
}

export type IpoStage = "open" | "upcoming" | "closed" | "listed";

/** Dates are compared as Indian calendar days. */
export const indiaToday = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export function stage(ipo: { open_date: string | null; close_date: string | null; listing_date: string | null }, today = indiaToday()): IpoStage {
  if (ipo.listing_date && ipo.listing_date <= today) return "listed";
  if (ipo.close_date && ipo.close_date < today) return "closed";
  if (ipo.open_date && ipo.open_date <= today) return "open";
  return "upcoming";
}

export function daysUntil(day: string, today = indiaToday()) {
  return Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
}
