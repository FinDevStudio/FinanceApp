import { getFundStats } from "@/lib/fund-stats";
import { getGold } from "@/lib/market";

/** One fund's prices over a year, thinned to 120 points. */
export type Series = { code: string; name: string; dates: string[]; values: number[]; change1y: number | null };

export type LandingData = {
  gold: { price24: number; price22: number; at: string } | null;
  fundCount: number | null;
};

export async function getLandingData(): Promise<LandingData> {
  const [gold, stats] = await Promise.all([getGold(), getFundStats()]);
  return {
    gold: gold.latest ? { price24: gold.latest.price_24k, price22: gold.latest.price_22k, at: gold.latest.captured_at } : null,
    fundCount: stats?.total ?? null,
  };
}
