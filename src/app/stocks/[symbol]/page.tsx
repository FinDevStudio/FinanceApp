import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TradingView } from "@/components/tradingview";
import { STOCKS, tickerOf } from "@/lib/stocks";

export default async function Stock({ params }: { params: Promise<{ symbol: string }> }) {
  const raw = decodeURIComponent((await params).symbol);
  const symbol = tickerOf(raw);
  if (!symbol) notFound();
  const name = STOCKS.find((s) => s.symbol === symbol)?.name ?? symbol;
  return (
    <PageShell title={name} intro={`BSE: ${symbol}`}>
      <p className="mb-4 text-sm"><Link href="/stocks" className="font-semibold text-brand">All stocks</Link></p>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-3 lg:col-span-2"><TradingView widget="symbol-info" symbol={symbol} height={190} /></section>
        <section className="panel p-3 lg:col-span-2">
          <h2 className="mb-2 px-2 text-xl">Price, past year</h2>
          <TradingView widget="advanced-chart" symbol={symbol} height={480} config={{ interval: "D", range: "12M", timezone: "Asia/Kolkata", style: "3", allow_symbol_change: false, withdateranges: true, hide_volume: false, backgroundColor: "rgba(0,0,0,0)" }} />
        </section>
        <section className="panel p-3">
          <h2 className="mb-2 px-2 text-xl">Company performance</h2>
          <TradingView widget="financials" symbol={symbol} height={600} config={{ displayMode: "regular" }} />
        </section>
        <section className="panel p-3">
          <h2 className="mb-2 px-2 text-xl">About the company</h2>
          <TradingView widget="symbol-profile" symbol={symbol} height={600} />
        </section>
      </div>
      <p className="mt-4 text-xs text-muted">Shown by TradingView from BSE end-of-day data, so it is not a live quote. This is not advice to buy or sell.</p>
    </PageShell>
  );
}
