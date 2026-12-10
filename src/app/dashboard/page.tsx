import { DashboardView, type DashboardData } from "@/components/dashboard-view";
import { requireViewer } from "@/lib/auth";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "My Dashboard", robots: { index: false, follow: false } };
import { stage } from "@/lib/core/ipo";
import { getGold, getIpos } from "@/lib/market";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const viewer = await requireViewer();
  const db = (await createClient())!;
  const [gold, { ipos }, rules, reminders] = await Promise.all([
    getGold(),
    getIpos(),
    db.from("alert_rules").select("active,scheme:mutual_fund_schemes(scheme_code,scheme_name,plan_type,option_type,nav,nav_date)"),
    db.from("ipo_reminders").select("ipo_id"),
  ]);

  const monthAgo = gold.readings.findLast((r) => Date.parse(r.captured_at) <= Date.now() - 30 * 86_400_000);
  const funds = new Map<number, DashboardData["funds"][number]>();
  type Scheme = { scheme_code: number; scheme_name: string; plan_type: string | null; option_type: string | null; nav: string | null; nav_date: string | null };
  for (const rule of (rules.data ?? []) as unknown as { scheme: Scheme | null }[]) {
    const s = rule.scheme;
    if (s) funds.set(s.scheme_code, { code: s.scheme_code, name: [s.scheme_name, s.plan_type, s.option_type].filter(Boolean).join(", "), nav: s.nav == null ? null : Number(s.nav), navDate: s.nav_date });
  }
  // Ones you asked to be reminded about come first, then whatever closes or opens soonest.
  const mine = new Set((reminders.data ?? []).map((r) => r.ipo_id));
  const live = ipos.filter((i) => ["open", "upcoming"].includes(stage(i)))
    .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || (a.close_date ?? "9").localeCompare(b.close_date ?? "9"));

  return <DashboardView data={{
    email: viewer.email,
    gold: gold.latest,
    goldMonthChange: gold.latest && monthAgo ? ((gold.latest.price_24k - monthAgo.price_24k) / monthAgo.price_24k) * 100 : null,
    activeAlerts: (rules.data ?? []).filter((r) => r.active).length,
    reminders: mine.size,
    funds: [...funds.values()],
    ipos: live.slice(0, 6),
    openCount: ipos.filter((i) => stage(i) === "open").length,
  }} />;
}
