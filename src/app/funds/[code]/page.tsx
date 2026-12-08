import { notFound } from "next/navigation";
import { AlertForm } from "@/components/alert-form";
import { PageShell } from "@/components/page-shell";
import { PriceChart, type Point } from "@/components/price-chart";
import { day, money } from "@/lib/format";
import { fetchAll } from "@/lib/fetch-all";
import { fetchHistory } from "@/lib/jobs/sources";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Fund({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^\d{1,9}$/.test(code)) notFound();
  const db = await createClient();
  const { data: fund } = db
    ? await db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name,nav,nav_date,category,plan_type,option_type,amc:amcs(name)").eq("scheme_code", Number(code)).maybeSingle()
    : { data: null };
  if (!fund || !db) notFound();

  // Full history comes from mfapi.in; our saved AMFI prices cover for it if it is down.
  let points: Point[] = [];
  let source = "mfapi.in (a copy of AMFI data)";
  try {
    points = (await fetchHistory(fund.scheme_code, 21_600)).map((p) => ({ date: p.date, value: p.nav }));
  } catch {
    source = "prices saved from AMFI";
    const saved = await fetchAll<{ nav_date: string; nav: string }>((from, to) =>
      db.from("scheme_nav_history").select("nav_date,nav").eq("scheme_id", fund.id).order("nav_date").range(from, to)).catch(() => []);
    points = saved.map((p) => ({ date: p.nav_date, value: Number(p.nav) }));
  }
  const nav = fund.nav == null ? null : Number(fund.nav);
  // The AMFI price can be newer than the history copy.
  if (nav != null && fund.nav_date && (!points.length || fund.nav_date > points[points.length - 1].date)) points.push({ date: fund.nav_date, value: nav });

  const amc = (fund.amc as unknown as { name: string } | null)?.name;
  return (
    <PageShell title={fund.scheme_name} intro={[amc, fund.category, fund.plan_type, fund.option_type].filter(Boolean).join(", ")}>
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
        <section className="panel p-6">
          <p className="font-display text-5xl font-bold tabular-nums">{nav == null ? "No price" : money(nav)}</p>
          <p className="mb-6 text-sm text-muted">NAV on {day(fund.nav_date)}, from AMFI. Scheme code {fund.scheme_code}.</p>
          <PriceChart points={points} label="NAV" />
          <p className="mt-3 text-xs text-muted">History: {source}. Past performance does not indicate future returns.</p>
        </section>
        <AlertForm schemeId={fund.id} price={nav} />
      </div>
    </PageShell>
  );
}
