import Link from "next/link";
import { IpoCard } from "@/components/ipo-card";
import { NewsList } from "@/components/news-list";
import { PageShell } from "@/components/page-shell";
import { day, money } from "@/lib/format";
import type { GoldReading, Ipo } from "@/lib/market";

export type DashboardData = {
  email: string;
  gold: GoldReading | null;
  goldMonthChange: number | null;
  activeAlerts: number;
  reminders: number;
  funds: { code: number; name: string; nav: number | null; navDate: string | null }[];
  ipos: Ipo[];
  openCount: number;
};

export function DashboardView({ data }: { data: DashboardData }) {
  const tiles = [
    { label: "24K gold, per gram", value: data.gold ? money(data.gold.price_24k, 0) : "–", note: data.goldMonthChange == null ? "" : `${data.goldMonthChange >= 0 ? "+" : ""}${data.goldMonthChange.toFixed(1)}% in 30 days`, href: "/gold" },
    { label: "22K gold, per gram", value: data.gold ? money(data.gold.price_22k, 0) : "–", note: "", href: "/gold" },
    { label: "Price alerts on", value: String(data.activeAlerts), note: `${data.reminders} IPO reminder${data.reminders === 1 ? "" : "s"}`, href: "/alerts" },
    { label: "IPOs open now", value: String(data.openCount), note: "", href: "/ipo" },
  ];
  return (
    <PageShell title="Your dashboard" intro={`Signed in as ${data.email}.`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="panel p-4 transition-colors hover:border-brand md:p-5">
            <p className="text-xs font-semibold text-muted">{t.label}</p>
            <p className="mt-1 font-display text-3xl font-bold tabular-nums">{t.value}</p>
            <p className="min-h-4 text-xs text-muted">{t.note}</p>
          </Link>
        ))}
      </div>

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-2xl">Your funds</h2><Link href="/funds" className="text-sm font-semibold text-brand">Find a fund</Link></div>
        {data.funds.length ? (
          <ul className="panel divide-y divide-line">
            {data.funds.map((f) => (
              <li key={f.code}>
                <Link href={`/funds/${f.code}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-canvas">
                  <span className="min-w-0 font-semibold">{f.name}</span>
                  <span className="shrink-0 text-right"><span className="block font-display text-xl font-bold tabular-nums">{f.nav == null ? "–" : money(f.nav)}</span><span className="text-xs text-muted">{day(f.navDate)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="panel p-5 text-sm text-muted">Set an alert on a fund and its daily price shows up here.</p>}
      </section>

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-2xl">IPOs to watch</h2><Link href="/ipo" className="text-sm font-semibold text-brand">All IPOs</Link></div>
        {data.ipos.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.ipos.map((ipo) => <IpoCard key={ipo.id} ipo={ipo} />)}</div>
          : <p className="panel p-5 text-sm text-muted">No open or upcoming IPOs right now.</p>}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-2xl">News</h2>
        <NewsList limit={6} />
      </section>
    </PageShell>
  );
}
