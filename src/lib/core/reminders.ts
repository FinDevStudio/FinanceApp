/** Which IPO closing reminder is due right now. No imports, so it can be tested on its own. */
export type ReminderKind = "last_day" | "two_hours" | "half_hour";
export type ReminderChoice = Record<ReminderKind, boolean> & {
  last_day_sent_at: string | null;
  two_hours_sent_at: string | null;
  half_hour_sent_at: string | null;
};

/** UPI applications must be approved by 5 pm on the closing day. Some brokers stop earlier. */
export const DEFAULT_CLOSE_TIME = "17:00";

/**
 * Each reminder has its own window, so a late one is skipped rather than sent beside the next:
 * last day from 9 am, then 2 hours before closing, then 30 minutes before.
 */
export function dueReminder(choice: ReminderChoice, closeDate: string, now: number, closeTime = DEFAULT_CLOSE_TIME): ReminderKind | null {
  const at = (time: string) => Date.parse(`${closeDate}T${time}:00+05:30`);
  const close = at(closeTime);
  const windows: [ReminderKind, number, number][] = [
    ["last_day", at("09:00"), close - 2 * 3_600_000],
    ["two_hours", close - 2 * 3_600_000, close - 30 * 60_000],
    ["half_hour", close - 30 * 60_000, close],
  ];
  const open = windows.find(([, from, to]) => now >= from && now < to);
  if (!open) return null;
  const kind = open[0];
  return choice[kind] && !choice[`${kind}_sent_at`] ? kind : null;
}

export function reminderLine(kind: ReminderKind, name: string, closeTime = DEFAULT_CLOSE_TIME) {
  const [h, m] = closeTime.split(":").map(Number);
  const clock = `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
  const when = kind === "last_day" ? "closes today" : kind === "two_hours" ? "closes in about 2 hours" : "closes in about 30 minutes";
  return `${name} IPO ${when} (${clock} IST)`;
}
