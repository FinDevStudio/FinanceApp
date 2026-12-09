import Link from "next/link";
import { IpoCard } from "@/components/ipo-card";
import { FinancialNews } from "@/components/landing/financial-news";
import { Peaks } from "@/components/landing/peaks/peaks";
import { stage } from "@/lib/core/ipo";
import { getLandingData } from "@/lib/landing-data";
import { getIpos } from "@/lib/market";
import { getPeakFunds } from "@/lib/peak-funds";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [data, funds, { ipos }] = await Promise.all([getLandingData(), getPeakFunds(), getIpos()]);
  const soon = ipos.filter((i) => stage(i) === "open" || stage(i) === "upcoming")
    .sort((a, b) => (a.open_date ?? "").localeCompare(b.open_date ?? "")).slice(0, 6);

  return (
    <Peaks data={data} funds={funds}>
      <section className="bg-canvas">
        <div className="mx-auto max-w-7xl px-5 py-24 md:px-8">
          <h2 className="max-w-3xl text-4xl md:text-6xl">IPOs worth a date in your calendar</h2>
          {soon.length ? (
            <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{soon.map((ipo) => <IpoCard key={ipo.id} ipo={ipo} />)}</div>
          ) : <p className="mt-6 text-muted">No open or upcoming IPOs in our records right now.</p>}
          <Link href="/ipo" className="btn-primary mt-8">See every IPO</Link>
        </div>
      </section>
      <FinancialNews />
    </Peaks>
  );
}
