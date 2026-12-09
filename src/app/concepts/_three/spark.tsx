import type { StageFund } from "./types";

/** A small five year price line for one fund. Style the `path` where it is used. */
export function Spark({ fund }: { fund: StageFund }) {
  const low = Math.min(...fund.values), high = Math.max(...fund.values);
  const d = fund.values.map((v, i) => `${i ? "L" : "M"}${((i / (fund.values.length - 1)) * 300).toFixed(1)} ${(76 - ((v - low) / (high - low || 1)) * 70).toFixed(1)}`).join("");
  return <svg viewBox="0 0 300 80" aria-label={`Price of ${fund.name} over five years`}><path d={d} /></svg>;
}
