import Link from "next/link";
import { IpoCard } from "@/components/ipo-card";
import { AlertStory } from "@/components/landing/alert-story";
import { FundField } from "@/components/landing/fund-field";
import { GoldBand } from "@/components/landing/gold-band";
import { FinancialNews } from "@/components/landing/financial-news";
import { stage } from "@/lib/core/ipo";
import { getFundStats } from "@/lib/fund-stats";
import { getGold, getIpos } from "@/lib/market";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [stats, gold, { ipos }] = await Promise.all([getFundStats(), getGold(), getIpos()]);
  const soon = ipos.filter((i) => stage(i) === "open" || stage(i) === "upcoming").slice(0, 3);

  return (
    <main>
      {stats ? <FundField stats={stats} /> : (
        <section className="flex min-h-[80vh] flex-col items-center justify-center bg-band px-5 text-center text-onband">
          <h1 className="max-w-3xl text-5xl font-bold md:text-7xl">Track funds, gold and IPOs</h1>
          <p className="mt-5 max-w-md text-onband/70">Fund data could not be loaded. Check the Supabase keys in .env, then run the price job.</p>
          <Link href="/funds" className="btn mt-7 bg-marigold text-night">Search funds</Link>
        </section>
      )}
      <AlertStory />
      <GoldBand price24={gold.latest?.price_24k ?? null} price22={gold.latest?.price_22k ?? null} />
      <FinancialNews />
      <section className="bg-canvas">
        <div className="mx-auto max-w-7xl px-5 py-24 md:px-8">
          <h2 className="text-4xl font-bold md:text-6xl">IPOs worth a date in your calendar</h2>
          {soon.length ? (
            <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{soon.map((ipo) => <IpoCard key={ipo.id} ipo={ipo} />)}</div>
          ) : <p className="mt-6 text-muted">No open or upcoming IPOs in our records right now.</p>}
          <Link href="/ipo" className="btn-primary mt-8">See the IPO tracker</Link>
          <p className="mt-16 max-w-2xl text-xs text-muted">
            Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice. Data may be delayed or incomplete.
          </p>
        </div>
      </section>
    </main>
  );
}
