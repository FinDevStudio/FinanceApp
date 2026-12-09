import type { StageFund } from "../_three/types";

/** The price at the end of each of the last twenty quarters. */
export function quarters(fund: StageFund) {
  const ends = new Map<string, number>();
  fund.dates.forEach((date, i) => ends.set(`${date.slice(0, 4)}-${Math.ceil(Number(date.slice(5, 7)) / 3)}`, fund.values[i]));
  return [...ends].slice(-20).map(([key, value]) => ({ year: key.slice(0, 4), quarter: Number(key.slice(5)), value }));
}
