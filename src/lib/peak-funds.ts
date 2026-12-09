import { unstable_cache } from "next/cache";
import { fetchHistory } from "@/lib/jobs/sources";
import type { Series } from "@/lib/landing-data";

/** 20 well-known Direct Growth funds, by AMFI scheme code. A fixed list, not a ranking or advice. */
const FUNDS: [code: number, name: string][] = [
  [122639, "Parag Parikh Flexi Cap"], [118955, "HDFC Flexi Cap"], [120166, "Kotak Flexi Cap"],
  [120586, "ICICI Pru Large Cap"], [118632, "Nippon India Large Cap"], [119598, "SBI Large Cap"], [118825, "Mirae Asset Large Cap"],
  [118989, "HDFC Mid Cap"], [119775, "Kotak Mid Cap"], [118668, "Nippon India Mid Cap"], [120505, "Axis Midcap"],
  [118778, "Nippon India Small Cap"], [125497, "SBI Small Cap"], [130503, "HDFC Small Cap"], [125354, "Axis Small Cap"], [120828, "Quant Small Cap"],
  [119835, "SBI Contra"], [120323, "ICICI Pru Value"], [118968, "HDFC Balanced Advantage"], [120716, "UTI Nifty 50 Index"],
];

type History = { dates: string[]; values: number[] };
type Loaded = { code: string; name: string; year: History; five: History; change1y: number; /** Highest price before the five years. */ high: number };

const yearsBefore = (date: string, years: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
};

async function loadFund([code, name]: (typeof FUNDS)[number]): Promise<Loaded | null> {
  const points = await fetchHistory(code);
  const last = points[points.length - 1];
  // Leave out a fund whose prices have stopped, or which is not yet a year old.
  if (!last || Date.now() - Date.parse(last.date) > 20 * 86_400_000) return null;
  const base = points.findLastIndex((p) => p.date <= yearsBefore(last.date, 1));
  if (base < 0) return null;
  const columns = (rows: typeof points): History => ({ dates: rows.map((p) => p.date), values: rows.map((p) => p.nav) });
  const fiveFrom = yearsBefore(last.date, 5);
  const year = points.slice(base);
  const step = (year.length - 1) / 119;
  return {
    code: String(code),
    name,
    year: columns(Array.from({ length: 120 }, (_, i) => year[Math.round(i * step)])),
    // Every day is kept, so the replay can name the exact date a price was reached.
    five: columns(points.filter((p) => p.date >= fiveFrom)),
    high: points.reduce((max, p) => (p.date < fiveFrom ? Math.max(max, p.nav) : max), 0),
    change1y: (last.nav / points[base].nav - 1) * 100,
  };
}

const load = unstable_cache(async () => {
  const results = await Promise.allSettled(FUNDS.map(loadFund));
  const funds = results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
  // Throwing keeps a bad day at the source from being remembered for six hours.
  if (funds.length < 10) throw new Error("Too few fund histories could be loaded");
  return funds;
}, ["peaks-funds-2"], { revalidate: 21_600 });

/** One year of each fund, highest return first. */
export async function getPeakFunds(): Promise<Series[]> {
  const funds = await load().catch(() => []);
  return funds.map(({ code, name, year, change1y }) => ({ code, name, change1y, ...year })).sort((a, b) => b.change1y - a.change1y);
}

/** Five years of daily prices for one fund on the list. */
export async function getFiveYears(code: string): Promise<History | null> {
  const funds = await load().catch(() => []);
  return funds.find((f) => f.code === code)?.five ?? null;
}

/** Every day of five years for each fund on the list, with the highest price before them. */
export async function getAllFiveYears() {
  const funds = await load().catch(() => []);
  return funds.map(({ code, name, five, high }) => ({ code, name, high, ...five }));
}
