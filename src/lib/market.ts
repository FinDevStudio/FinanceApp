import { DEFAULT_IMPORT_DUTY_PERCENT, goldPerGram } from "@/lib/core/gold";
import { fetchGoldSpot } from "@/lib/jobs/sources";
import { createClient } from "@/lib/supabase/server";

export type GoldReading = { captured_at: string; price_24k: number; price_22k: number; duty_percent: number; live?: boolean };

/** Saved readings, or a live one when none have been saved yet. */
export async function getGold(): Promise<{ latest: GoldReading | null; readings: GoldReading[]; saved: boolean }> {
  const db = await createClient();
  const result = db
    ? await db.from("gold_rates").select("captured_at,price_24k,price_22k,duty_percent").order("captured_at", { ascending: false }).limit(1000)
    : null;
  const readings = (result?.data ?? []).map((r) => ({ captured_at: r.captured_at, price_24k: Number(r.price_24k), price_22k: Number(r.price_22k), duty_percent: Number(r.duty_percent) })).reverse();
  const saved = Boolean(result && !result.error);
  if (readings.length) return { latest: readings[readings.length - 1], readings, saved };
  try {
    const { spot, updatedAt } = await fetchGoldSpot();
    const duty = Number(process.env.GOLD_IMPORT_DUTY_PERCENT || DEFAULT_IMPORT_DUTY_PERCENT);
    return { latest: { captured_at: updatedAt, duty_percent: duty, live: true, ...goldPerGram(spot, duty) }, readings, saved };
  } catch {
    return { latest: null, readings, saved };
  }
}

export type Ipo = {
  id: string; name: string; symbol: string | null; kind: "Mainboard" | "SME";
  open_date: string | null; close_date: string | null; allotment_date: string | null; listing_date: string | null;
  price_min: number | null; price_max: number | null; lot_size: number | null; min_amount: number | null;
  issue_size: string | null; info_url: string | null; source: string;
  sub_total: number | null; sub_qib: number | null; sub_nii: number | null; sub_retail: number | null; sub_updated_at: string | null;
  rumoured_premium: number | null; rumoured_updated_at: string | null;
  gmp_amount?: number | null; gmp_percentage?: number | null; gmp_updated_at?: string | null; gmp_source?: string | null;
  ipoguru_slug?: string | null; ipoguru_sector?: string | null; ipoguru_industry?: string | null; ipoguru_data?: Record<string, unknown> | null;
  canonical_key?: string | null; isin?: string | null; nse_symbol?: string | null; bse_scrip_code?: string | null;
  issue_status?: string | null; listing_confirmed_at?: string | null; listing_price?: number | null;
  listing_open?: number | null; listing_high?: number | null; listing_low?: number | null; listing_close?: number | null;
  latest_market_price?: number | null; latest_source_at?: string | null; source_status?: string | null;
};

export async function getIpos(): Promise<{ ipos: Ipo[]; saved: boolean }> {
  const db = await createClient();
  if (!db) return { ipos: [], saved: false };
  const { data, error } = await db.from("ipos").select("*").order("close_date", { ascending: false, nullsFirst: true }).limit(1000);
  return { ipos: (data ?? []) as Ipo[], saved: !error };
}
