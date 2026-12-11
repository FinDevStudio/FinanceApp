import Link from "next/link";
import { IpoReminder } from "@/components/ipo-reminder";
import { daysUntil, indiaToday, stage } from "@/lib/core/ipo";
import type { Ipo } from "@/lib/market";
import { day, indiaTime, issueSize, money } from "@/lib/format";
import { tickerOf } from "@/lib/stocks";

const num = (value: number | null | undefined) => (value == null ? null : Number(value));
const signed = (n: number, digits = 2) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(digits)}`;

/** Price against the issue price, which is the top of the band. */
function Move({ label, price, issue }: { label: string; price: number; issue: number | null }) {
  const gain = issue ? ((price - issue) / issue) * 100 : null;
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold tabular-nums">{money(price)}</dd>{gain != null && <dd className={`text-sm font-bold tabular-nums ${gain >= 0 ? "text-up" : "text-down"}`}>{signed(gain)}% {gain >= 0 ? "gain" : "loss"}</dd>}</div>;
}
const inDays = (date: string) => { const n = daysUntil(date); return n === 1 ? "tomorrow" : `in ${n} days`; };

function status(ipo: Ipo): { text: string; hot: boolean } {
  const where = stage(ipo);
  if (where === "upcoming") return { text: ipo.open_date && daysUntil(ipo.open_date) > 0 ? `Opens ${inDays(ipo.open_date)}` : "Dates not announced", hot: false };
  if (where === "open") return !ipo.close_date ? { text: "Open now", hot: true } : daysUntil(ipo.close_date) === 0 ? { text: "Closes today", hot: true } : { text: `Closes ${inDays(ipo.close_date)}`, hot: true };
  if (where === "recently_listed" || where === "historical") return { text: ipo.listing_date ? `Listed ${day(ipo.listing_date, false)}` : "Listed", hot: false };
  if (where === "withdrawn") return { text: "Withdrawn", hot: false };
  if (where === "cancelled") return { text: "Cancelled", hot: false };
  return { text: "Closed", hot: false };
}

export function IpoCard({ ipo }: { ipo: Ipo }) {
  const low = num(ipo.price_min), high = num(ipo.price_max);
  const rumour = num(ipo.gmp_amount ?? ipo.rumoured_premium);
  const rumourAt = ipo.gmp_amount != null ? ipo.gmp_updated_at : ipo.rumoured_updated_at;
  const bids = ([["QIB", num(ipo.sub_qib)], ["NII", num(ipo.sub_nii)], ["Retail", num(ipo.sub_retail)]] as const).filter((b): b is readonly ["QIB" | "NII" | "Retail", number] => b[1] != null);
  // Zero everywhere means the exchange sent no figures, not that nobody bid.
  const total = num(ipo.sub_total) || null;
  const bidding = total != null || bids.some(([, v]) => v > 0);
  const most = Math.max(1, ...bids.map(([, v]) => v));
  const minimum = num(ipo.min_amount);
  const listingPrice = num(ipo.listing_price), latest = num(ipo.latest_market_price);
  const { text, hot } = status(ipo);
  const results = ipo.financials ?? [];
  const listed = ["recently_listed", "historical"].includes(stage(ipo)) || listingPrice != null;
  // Only main board shares can be charted: SME shares are not on the free BSE feed under this symbol.
  const ticker = listed && ipo.kind === "Mainboard" ? tickerOf(ipo.nse_symbol ?? ipo.symbol ?? "") : "";
  const canRemind = Boolean(ipo.close_date && ipo.close_date >= indiaToday() && !/withdrawn|cancelled/i.test(ipo.issue_status ?? ""));

  return (
    <article className="panel flex flex-col p-5">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold">
        <span className={`rounded-full px-3 py-1 ${hot ? "bg-sun text-night" : "bg-canvas text-ink"}`}>{text}</span>
        <span className="text-muted">{ipo.kind}</span>
      </div>
      <h3 className="mt-3 text-xl leading-tight">{ipo.name}</h3>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {([
          ["Price band", high == null ? "Not announced" : low === high || low == null ? money(high, 0) : `${money(low, 0)} to ${money(high, 0)}`],
          ["Lot size", ipo.lot_size ? `${ipo.lot_size} shares` : "Not announced"],
          ["One lot costs", minimum && minimum > 0 ? money(minimum, 0) : "Not announced"],
          ["Issue size", issueSize(ipo.issue_size)],
        ] as const).map(([term, value]) => <div key={term}><dt className="text-xs text-muted">{term}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
      </dl>

      <dl className="mt-4 grid grid-cols-4 gap-2 border-y border-line py-3 text-center">
        {([["Opens", ipo.open_date], ["Closes", ipo.close_date], ["Allotment", ipo.allotment_date], ["Listing", ipo.listing_date]] as const).map(([term, date]) => (
          <div key={term}><dt className="text-[11px] text-muted">{term}</dt><dd className="text-sm font-bold">{date ? day(date, false) : "–"}</dd></div>
        ))}
      </dl>

      {bidding && (
        <div className="mt-4">
          <p className="flex items-baseline justify-between text-sm font-semibold">Times subscribed{total != null && <span className="font-display text-2xl font-bold tabular-nums">{total.toFixed(2)}x</span>}</p>
          <ul className="mt-2 space-y-1.5">
            {bids.map(([name, value]) => (
              <li key={name} className="grid grid-cols-[3rem_1fr_4rem] items-center gap-2 text-xs">
                <span className="text-muted">{name}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-canvas"><span className="grow-x block h-full rounded-full bg-sun" style={{ width: `${(value / most) * 100}%` }} /></span>
                <span className="text-right font-semibold tabular-nums">{value.toFixed(2)}x</span>
              </li>
            ))}
          </ul>
          {ipo.sub_updated_at && <p className="mt-1.5 text-[11px] text-muted">As of {indiaTime(ipo.sub_updated_at)}</p>}
        </div>
      )}

      {(listingPrice != null || latest != null) && (
        <dl className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-canvas p-3">
          <div><dt className="text-xs text-muted">Issue price</dt><dd className="font-semibold tabular-nums">{high == null ? "–" : money(high)}</dd></div>
          {listingPrice != null && <Move label="Listed at" price={listingPrice} issue={high} />}
          {latest != null && <Move label="Last recorded" price={latest} issue={high} />}
        </dl>
      )}

      {rumour != null && (
        <details className="mt-4 rounded-2xl border border-dashed border-line p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Rumoured price{high != null && <span className="ml-2 tabular-nums">{money(high + rumour, 0)}</span>}</summary>
          <p className="mt-2">Unofficial talk puts it at {rumour < 0 ? "a discount" : "a premium"} of about <b>{money(Math.abs(rumour), 0)}</b> a share{high != null && " to the issue price"}.</p>
          <p className="mt-1 text-xs text-muted">
            A rumour, not a quote. Not from any exchange, SEBI or the company. It can be wrong or manipulated and says nothing certain about the listing price. We do not deal in the grey market or recommend it. Do not decide on the basis of this.
            {rumourAt && ` Noted ${indiaTime(rumourAt)}.`}
          </p>
        </details>
      )}

      {(results.length > 0 || ipo.ipoguru_industry || ticker) && (
        <div className="mt-4 text-sm">
          <p className="font-semibold">Company</p>
          {ipo.ipoguru_industry && <p className="text-muted">{[ipo.ipoguru_sector, ipo.ipoguru_industry].filter(Boolean).join(", ")}</p>}
          {results.length > 0 && (
            <table className="mt-2 w-full text-xs tabular-nums">
              <thead><tr className="text-muted"><th className="text-left font-medium">₹ crore</th><th className="text-right font-medium">Revenue</th><th className="text-right font-medium">Profit</th></tr></thead>
              <tbody>{results.map((r) => <tr key={r.year} className="border-t border-line"><td className="py-1">{r.year}</td><td className="text-right">{r.revenue?.toLocaleString("en-IN") ?? "–"}</td><td className={`text-right ${r.profit != null && r.profit < 0 ? "text-down" : ""}`}>{r.profit?.toLocaleString("en-IN") ?? "–"}</td></tr>)}</tbody>
            </table>
          )}
          {ticker && <Link href={`/stocks/${ticker}`} className="mt-2 inline-block font-semibold text-brand">Share price and company results</Link>}
        </div>
      )}

      <div className="mt-auto pt-4">
        {canRemind && <IpoReminder ipoId={ipo.id} />}
        <p className="mt-3 flex flex-wrap justify-between gap-2 text-[11px] text-muted">
          <span>{ipo.source === "manual" ? "Added by us" : `From ${ipo.source}`}{ipo.latest_source_at ? `, checked ${indiaTime(ipo.latest_source_at)}` : ""}</span>
          {ipo.info_url && <a href={ipo.info_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand">Official details</a>}
        </p>
      </div>
    </article>
  );
}
