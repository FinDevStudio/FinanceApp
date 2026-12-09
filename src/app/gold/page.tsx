import Link from "next/link";
import { AlertForm } from "@/components/alert-form";
import { PageShell } from "@/components/page-shell";
import { PriceChart } from "@/components/price-chart";
import { SetupNotice } from "@/components/setup-notice";
import { getGold } from "@/lib/market";
import { indiaTime, money } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Gold() {
  const { latest, readings, saved } = await getGold();
  return (
    <PageShell title="Gold today" intro="An all-India estimate for 24 and 22 karat gold, read five times a day.">
      {!saved && <SetupNotice />}
      {!latest && <p role="alert" className="panel mb-4 p-4 text-sm">The live international price could not be read just now. Try again in a minute.</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-4">
          {latest && (
            <section className="panel grid gap-6 p-6 sm:grid-cols-2">
              {([["24 karat", latest.price_24k, "text-ink"], ["22 karat", latest.price_22k, "text-brand"]] as const).map(([name, price, tone]) => (
                <div key={name}>
                  <p className="text-sm font-semibold text-muted">{name}, per gram</p>
                  <p className={`font-display text-5xl font-bold tabular-nums ${tone}`}>{money(price, 0)}</p>
                  <p className="mt-1 text-sm text-muted">{money(price * 10, 0)} per 10 grams</p>
                </div>
              ))}
              <p className="text-xs text-muted sm:col-span-2">
                {latest.live ? "Live reading" : "Read"} {indiaTime(latest.captured_at)}. Calculated from the international price (gold-api.com) plus {latest.duty_percent}% import duty.
                It is not a jeweller&apos;s quote: 3% GST and making charges are extra, and shop rates differ.
              </p>
            </section>
          )}
          <section className="panel p-6">
            <h2 className="mb-4 text-2xl font-bold">24 karat over time</h2>
            <PriceChart points={readings.map((r) => ({ date: r.captured_at, value: r.price_24k }))} label="24K per gram" color="#c4861a" />
          </section>
          <Link href="/gold-funds" className="btn-primary">See gold funds and ETFs</Link>
        </div>
        <AlertForm gold={{ price_24k: latest?.price_24k ?? null, price_22k: latest?.price_22k ?? null }} />
      </div>
    </PageShell>
  );
}
