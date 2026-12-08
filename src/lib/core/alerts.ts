/** Decides whether an alert rule should send an email. No imports, so it can be tested on its own. */
export type AlertKind = "above" | "below" | "drop" | "periodic";

export type AlertRule = {
  kind: AlertKind;
  target: number | null;
  percent: number | null;
  every_days: number | null;
  reference_value: number | null;
  is_met: boolean;
  last_sent_at: string | null;
};

export type Verdict = {
  send: boolean;
  /** Saved whether or not an email goes out. */
  keep: Partial<AlertRule>;
  /** Saved only after the email is accepted, so a failed send is retried. */
  afterSend: Partial<AlertRule>;
  reason: string;
};

const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function judge(rule: AlertRule, value: number, now: Date): Verdict {
  const quiet: Verdict = { send: false, keep: {}, afterSend: {}, reason: "" };

  if (rule.kind === "above" || rule.kind === "below") {
    if (rule.target == null) return quiet;
    const met = rule.kind === "above" ? value >= rule.target : value <= rule.target;
    // Email once when the line is crossed, and again only after it has crossed back.
    if (!met) return { ...quiet, keep: rule.is_met ? { is_met: false } : {} };
    if (rule.is_met) return quiet;
    return { send: true, keep: {}, afterSend: { is_met: true }, reason: `is ${money(value)}, ${rule.kind === "above" ? "at or above" : "at or below"} your ${money(rule.target)}` };
  }

  if (rule.kind === "drop") {
    if (rule.percent == null) return quiet;
    // Measured from the highest value seen since the alert was set or last sent.
    const high = Math.max(rule.reference_value ?? value, value);
    const fall = ((high - value) / high) * 100;
    if (fall + 1e-9 < rule.percent) return { ...quiet, keep: high !== rule.reference_value ? { reference_value: high } : {} };
    return { send: true, keep: {}, afterSend: { reference_value: value }, reason: `is ${money(value)}, down ${fall.toFixed(2)}% from ${money(high)}` };
  }

  if (!rule.every_days) return quiet;
  // Six hours of slack, so a job that runs a little early still counts.
  const due = !rule.last_sent_at || now.getTime() - Date.parse(rule.last_sent_at) >= rule.every_days * 86_400_000 - 21_600_000;
  return due ? { send: true, keep: {}, afterSend: {}, reason: `is ${money(value)}` } : quiet;
}
