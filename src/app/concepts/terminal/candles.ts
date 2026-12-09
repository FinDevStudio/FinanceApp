/** One month of a fund's daily prices. */
export type Candle = { month: string; open: number; high: number; low: number; close: number };

export function monthly(dates: string[], values: number[]): Candle[] {
  const made: Candle[] = [];
  dates.forEach((date, i) => {
    const month = date.slice(0, 7), value = values[i];
    const last = made[made.length - 1];
    if (last?.month !== month) made.push({ month, open: value, high: value, low: value, close: value });
    else Object.assign(last, { high: Math.max(last.high, value), low: Math.min(last.low, value), close: value });
  });
  return made;
}

export const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export type Direction = "above" | "below";

export const reached = (c: Candle, level: number, direction: Direction) => (direction === "above" ? c.high >= level : c.low <= level);
