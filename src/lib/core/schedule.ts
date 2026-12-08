/** When each job should run, in Indian time. supabase/schedule.sql uses the same times. */
const halfHourly = Array.from({ length: 24 }, (_, h) => [`${String(h).padStart(2, "0")}:15`, `${String(h).padStart(2, "0")}:45`]).flat();

export const SCHEDULE = {
  nav: ["10:30", "23:30"],
  gold: ["09:00", "11:30", "14:00", "17:00", "20:00"],
  ipo: ["10:00", "12:30", "15:00", "18:00"],
  backfill: halfHourly,
};

/** The most recent scheduled moment at or before `now`. */
export function latestSlot(times: string[], now: number) {
  const indiaDay = (offset: number) => new Date(now + 330 * 60_000 - offset * 86_400_000).toISOString().slice(0, 10);
  const slots = [indiaDay(0), indiaDay(1)].flatMap((day) => times.map((time) => Date.parse(`${day}T${time}:00+05:30`)));
  return Math.max(...slots.filter((slot) => slot <= now));
}

/**
 * Due when a scheduled moment has passed since the last attempt, so a job missed while the
 * computer slept runs once on waking. A failed job may also be retried after ten minutes.
 */
export function isDue(times: string[], now: number, last: { at: number; failed: boolean } | null, retry: boolean) {
  if (!last || last.at < latestSlot(times, now)) return true;
  return retry && last.failed && now - last.at >= 600_000;
}
