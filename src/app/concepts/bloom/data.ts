import { unstable_cache } from "next/cache";
import { fetchHistory } from "@/lib/jobs/sources";
import type { History } from "./tree";

/** Five years of daily prices for one scheme, with the highest price it reached before them. */
export const getTreeHistory = unstable_cache(async (code: number): Promise<History | null> => {
  const points = await fetchHistory(code);
  if (points.length < 60) return null;
  const start = new Date(`${points[points.length - 1].date}T00:00:00Z`);
  start.setUTCFullYear(start.getUTCFullYear() - 5);
  const from = start.toISOString().slice(0, 10);
  const recent = points.filter((p) => p.date >= from);
  const high = points.slice(0, points.length - recent.length).reduce((max, p) => Math.max(max, p.nav), 0);
  return { dates: recent.map((p) => p.date), values: recent.map((p) => p.nav), high };
}, ["bloom-history"], { revalidate: 21_600 });
