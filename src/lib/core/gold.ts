/**
 * India's rate is estimated from the international spot price plus import duty.
 * It is not a jeweller's quote: GST and making charges are not included.
 */
export const GRAMS_PER_TROY_OUNCE = 31.1034768;
/** 10% basic customs duty plus 5% AIDC, in force since 13 May 2026. */
export const DEFAULT_IMPORT_DUTY_PERCENT = 15;

const round = (n: number) => Math.round(n * 100) / 100;

export function goldPerGram(spotInrPerOunce: number, dutyPercent = DEFAULT_IMPORT_DUTY_PERCENT) {
  // Guard against a wrong unit or currency from the source.
  if (!Number.isFinite(spotInrPerOunce) || spotInrPerOunce < 50_000 || spotInrPerOunce > 5_000_000) {
    throw new Error(`Unexpected gold price from source: ${spotInrPerOunce}`);
  }
  if (!Number.isFinite(dutyPercent) || dutyPercent < 0 || dutyPercent > 100) throw new Error("Import duty must be between 0 and 100");
  const price24k = (spotInrPerOunce / GRAMS_PER_TROY_OUNCE) * (1 + dutyPercent / 100);
  return { price_24k: round(price24k), price_22k: round(price24k * 0.916) };
}

/** The duty in force on a past day: 6% from July 2024 until it rose on 13 May 2026. */
export const dutyOn = (date: string, current = DEFAULT_IMPORT_DUTY_PERCENT) => (date < "2026-05-13" ? 6 : current);

/** The last reading of each Indian day, oldest first. */
export function oneADay<T extends { captured_at: string }>(readings: T[]): T[] {
  const days = new Map<string, T>();
  for (const reading of readings) days.set(new Date(Date.parse(reading.captured_at) + 330 * 60_000).toISOString().slice(0, 10), reading);
  return [...days.keys()].sort().map((key) => days.get(key)!);
}
