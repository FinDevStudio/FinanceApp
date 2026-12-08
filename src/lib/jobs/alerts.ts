import type { SupabaseClient } from "@supabase/supabase-js";
import { judge, type AlertRule, type Verdict } from "@/lib/core/alerts";
import { fetchAll } from "@/lib/fetch-all";
import { emailReady, sendAlertEmail } from "./email";

type Stored = AlertRule & {
  id: string;
  user_id: string;
  asset: "fund" | "gold_24k" | "gold_22k";
  scheme: { scheme_name: string; nav: number | null; plan_type: string | null; option_type: string | null } | null;
};
type Hit = { rule: Stored; verdict: Verdict; line: string; value: number };

const asNumber = (n: unknown) => (n == null ? null : Number(n));

/** Checks every active rule for one kind of asset, then sends at most one email per person. */
export async function runAlerts(db: SupabaseClient, group: "fund" | "gold") {
  const assets = group === "fund" ? ["fund"] : ["gold_24k", "gold_22k"];
  const rules = await fetchAll<Stored>((from, to) =>
    db.from("alert_rules").select("*,scheme:mutual_fund_schemes(scheme_name,nav,plan_type,option_type)")
      .eq("active", true).in("asset", assets).order("id").range(from, to));

  let gold: { price_24k: number; price_22k: number } | null = null;
  if (group === "gold" && rules.length) {
    const { data, error } = await db.from("gold_rates").select("price_24k,price_22k").order("captured_at", { ascending: false }).limit(1);
    if (error) throw error;
    gold = data[0] ?? null;
  }

  const now = new Date();
  const byUser = new Map<string, Hit[]>();
  for (const rule of rules) {
    const value = asNumber(rule.asset === "fund" ? rule.scheme?.nav : rule.asset === "gold_24k" ? gold?.price_24k : gold?.price_22k);
    if (value == null) continue;
    const verdict = judge({ ...rule, target: asNumber(rule.target), percent: asNumber(rule.percent), reference_value: asNumber(rule.reference_value) }, value, now);
    if (Object.keys(verdict.keep).length) await db.from("alert_rules").update(verdict.keep).eq("id", rule.id);
    if (!verdict.send) continue;
    const label = rule.asset === "fund"
      ? [rule.scheme!.scheme_name, rule.scheme!.plan_type, rule.scheme!.option_type].filter(Boolean).join(", ")
      : `${rule.asset === "gold_24k" ? "24K" : "22K"} gold per gram (indicative)`;
    const hits = byUser.get(rule.user_id) ?? [];
    hits.push({ rule, verdict, value, line: `${label} ${verdict.reason}` });
    byUser.set(rule.user_id, hits);
  }

  const result = { checked: rules.length, due: [...byUser.values()].reduce((n, h) => n + h.length, 0), emails: 0, failed: 0, note: "" };
  if (byUser.size && !emailReady()) {
    result.note = "Alerts are due, but email is not set up yet";
    return result;
  }

  for (const [userId, hits] of byUser) {
    let failure: string | null = null;
    try {
      const { data, error } = await db.auth.admin.getUserById(userId);
      if (error) throw error;
      // Only write to addresses their owner has confirmed.
      if (!data.user.email || !data.user.email_confirmed_at) throw new Error("Email address is not confirmed");
      await sendAlertEmail(data.user.email, hits.map((h) => h.line));
      result.emails++;
    } catch (error) {
      failure = error instanceof Error ? error.message.slice(0, 300) : "Send failed";
      result.failed++;
    }
    await db.from("alert_events").insert(hits.map((h) => ({ rule_id: h.rule.id, user_id: userId, message: h.line, status: failure ? "failed" : "sent", error: failure })));
    if (!failure) {
      for (const h of hits) await db.from("alert_rules").update({ ...h.verdict.afterSend, last_sent_at: now.toISOString() }).eq("id", h.rule.id);
    }
  }
  return result;
}
