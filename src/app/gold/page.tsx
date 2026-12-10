import { AlertForm } from "@/components/alert-form";
import { PageShell } from "@/components/page-shell";
import { SetupNotice } from "@/components/setup-notice";
import { getGoldFunds } from "@/lib/gold-funds";
import { getGold } from "@/lib/market";
import { indiaTime, money } from "@/lib/format";
import { GoldFundList } from "../gold-funds/list";
import { GoldChart } from "./gold-chart";

export const dynamic = "force-dynamic";

export default async function Gold() {
  const [{ latest, readings, saved }, funds] = await Promise.all([getGold(), getGoldFunds()]);
  return (
    <PageShell title="Gold" intro="Live 24 and 22 karat prices, a year of history, gold ETFs and funds, and price alerts.">
      {!saved && <SetupNotice />}
      {!latest && <p role="alert" className="panel mb-4 p-4 text-sm">The gold price could not be read just now. Try again in a minute.</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          {latest && (
            <section className="grid gap-4 sm:grid-cols-2">
              {([["24 karat", latest.price_24k], ["22 karat", latest.price_22k]] as const).map(([name, price]) => (
                <div key={name} className="panel p-5">
                  <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                    {latest.live && <span aria-hidden className="size-2 rounded-full bg-up" />}{name}, per gram
                  </p>
                  <p className="mt-1 font-display text-4xl font-bold tabular-nums">{money(price, 0)}</p>
                  <p className="text-sm text-muted">{money(price * 10, 0)} per 10 grams</p>
                </div>
              ))}
            </section>
          )}
          {latest && (
            <p className="text-xs text-muted">
              {latest.live ? "Live price" : "Last saved price"}, {indiaTime(latest.captured_at)}. An estimate from the international price plus {latest.duty_percent}% import duty.
              It is not a shop rate: 3% GST and making charges are extra. Past days use the international price of that day and the duty then in force.
            </p>
          )}
          <GoldChart readings={readings} />
        </div>
        <AlertForm gold={{ price_24k: latest?.price_24k ?? null, price_22k: latest?.price_22k ?? null }} />
      </div>
      <section id="funds" className="mt-10 scroll-mt-24">
        <h2 className="text-2xl">Gold ETFs and funds</h2>
        <p className="mb-4 mt-1 text-sm text-muted">Prices are the official daily NAV from AMFI, not the price traded on the exchange. Open one for its history and alerts.</p>
        <GoldFundList funds={funds} />
      </section>
    </PageShell>
  );
}
