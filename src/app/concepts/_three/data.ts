import { stage } from "@/lib/core/ipo";
import { getFundStats } from "@/lib/fund-stats";
import { day } from "@/lib/format";
import { getGold, getIpos } from "@/lib/market";
import { getAllFiveYears } from "../peaks/funds";
import type { StageData } from "./types";

/** Real numbers for the 3D designs. Anything that fails to load is simply left empty. */
export async function getStageData(): Promise<StageData> {
  const [all, gold, { ipos }, stats] = await Promise.all([getAllFiveYears(), getGold(), getIpos(), getFundStats()]);
  const funds = all.map(({ code, name, dates, values }) => {
    const last = values.length - 1;
    const yearAgo = new Date(`${dates[last]}T00:00:00Z`);
    yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
    const from = yearAgo.toISOString().slice(0, 10);
    const base = Math.max(0, dates.findLastIndex((d) => d <= from));
    const kept = (_: unknown, i: number) => i % 5 === 0 || i === last;
    return {
      code,
      name,
      y1: (values[last] / values[base] - 1) * 100,
      y5: (values[last] / values[0] - 1) * 100,
      // About one point a week is enough for small charts.
      dates: dates.filter(kept),
      values: values.filter(kept),
    };
  });
  const soon = ipos
    .flatMap((ipo) => {
      const where = stage(ipo);
      if (where === "open") return [{ name: ipo.name, note: ipo.close_date ? `Open, closes ${day(ipo.close_date, false)}` : "Open now", when: ipo.close_date ?? "" }];
      if (where === "upcoming" && ipo.open_date) return [{ name: ipo.name, note: `Opens ${day(ipo.open_date, false)}`, when: ipo.open_date }];
      return [];
    })
    .sort((a, b) => a.when.localeCompare(b.when))
    .slice(0, 3)
    .map(({ name, note }) => ({ name, note }));
  return {
    funds,
    gold: gold.latest ? { price24: gold.latest.price_24k, price22: gold.latest.price_22k, at: gold.latest.captured_at } : null,
    ipos: soon,
    fundCount: stats?.total ?? null,
  };
}
