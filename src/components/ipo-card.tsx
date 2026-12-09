import { daysUntil, stage } from "@/lib/core/ipo";
import { day, indiaTime, money } from "@/lib/format";
import type { Ipo } from "@/lib/market";

const num = (n: number | null) => (n == null ? null : Number(n));

function deadline(ipo: Ipo) {
  const s = stage(ipo);
  if (s === "open" && ipo.close_date) {
    const left = daysUntil(ipo.close_date);
    return left === 0 ? "Last day to apply" : `${left} ${left === 1 ? "day" : "days"} left to apply`;
  }
  if (s === "upcoming" && ipo.open_date) {
    const wait = daysUntil(ipo.open_date);
    return wait <= 0 ? "Opens today" : `Opens in ${wait} ${wait === 1 ? "day" : "days"}`;
  }
  return s === "recently_listed" || s === "historical" ? "Exchange listing confirmed" : s === "awaiting_listing" ? "Awaiting exchange listing" : s === "cancelled" || s === "withdrawn" ? `Issue ${s}` : s === "closed" ? "Applications closed" : "Dates not announced";
}

export function IpoCard({ ipo }: { ipo: Ipo }) {
  const low = num(ipo.price_min), high = num(ipo.price_max), gmp = num(ipo.gmp_amount ?? null);
  const bids = [["QIB", num(ipo.sub_qib)], ["NII", num(ipo.sub_nii)], ["Retail", num(ipo.sub_retail)]] as const;
  const most = Math.max(1, ...bids.map(([, v]) => v ?? 0));
  const open = stage(ipo) === "open";
  const confirmed = Boolean(ipo.listing_confirmed_at);
  const listingPrice = ipo.listing_price == null ? null : Number(ipo.listing_price);
  const listingClose = ipo.listing_close == null ? null : Number(ipo.listing_close);
  const latestPrice = ipo.latest_market_price == null ? null : Number(ipo.latest_market_price);
  const issuePrice = listingPrice ?? high;

  return (
    <article className="panel flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xl font-bold leading-tight">{ipo.name}</h3>
        <span className="shrink-0 rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-muted">{ipo.kind}</span>
      </div>
      <p className={`mt-2 w-fit rounded-full px-3 py-1 text-sm font-semibold ${open ? "bg-marigold text-night" : "bg-canvas text-ink"}`}>{deadline(ipo)}</p>
      {(ipo.ipoguru_sector || ipo.ipoguru_industry) && <p className="mt-2 text-xs text-muted">{[ipo.ipoguru_sector, ipo.ipoguru_industry].filter(Boolean).join(" · ")}</p>}

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {([
          ["Opens", day(ipo.open_date, false)], ["Closes", day(ipo.close_date, false)],
          ["Allotment", day(ipo.allotment_date, false)], ["Listing", day(ipo.listing_date, false)],
          ["Price band", high == null ? "Not announced" : low === high || low == null ? money(high, 0) : `${money(low, 0)} to ${money(high, 0)}`],
          ["Lot size", ipo.lot_size ? `${ipo.lot_size} shares` : "Not announced"],
          ["Issue size", ipo.issue_size ?? "Not provided"],
        ] as const).filter(([term]) => !["Opens","Closes","Allotment","Listing"].includes(term) || ({Opens:ipo.open_date,Closes:ipo.close_date,Allotment:ipo.allotment_date,Listing:ipo.listing_date} as Record<string,string|null>)[term] != null).map(([term, value]) => (
          <div key={term}><dt className="text-xs text-muted">{term}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
      {ipo.min_amount != null && Number.isFinite(Number(ipo.min_amount)) && Number(ipo.min_amount) > 0 && <p className="mt-2 text-xs text-muted">Minimum investment for one lot: <span className="font-semibold text-ink">{money(Number(ipo.min_amount), 0)}</span></p>}

      {(listingPrice != null || listingClose != null || latestPrice != null) && <div className="mt-4 rounded-xl bg-canvas p-3"><p className="text-sm font-semibold">Exchange listing performance {confirmed ? "- confirmed" : "- unconfirmed"}</p><dl className="mt-2 grid grid-cols-2 gap-2 text-xs"><div><dt className="text-muted">Issue price</dt><dd className="font-semibold">{listingPrice == null ? "Not available" : money(listingPrice,2)}</dd></div><div><dt className="text-muted">Listing close</dt><dd className="font-semibold">{listingClose == null ? "Not available" : money(listingClose,2)}</dd></div><div><dt className="text-muted">Latest price</dt><dd className="font-semibold">{latestPrice == null ? "Not available" : money(latestPrice,2)}</dd></div><div><dt className="text-muted">Gain vs issue</dt><dd className="font-semibold">{latestPrice == null || issuePrice == null || issuePrice<=0 ? "Not available" : `${((latestPrice/issuePrice-1)*100).toFixed(2)}%`}</dd></div></dl><p className="mt-2 text-[11px] text-muted">Latest market price and listing data are displayed only when present in official exchange records.</p></div>}

      {bids.some(([, value]) => value != null) && <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-semibold">Times subscribed</p>
        <ul className="mt-2 space-y-2">
            {bids.filter(([, value]) => value != null).map(([name, value]) => (
              <li key={name} className="text-xs">
                <div className="flex justify-between"><span className="text-muted">{name} subscription</span><span className="font-semibold tabular-nums">{value!.toFixed(2)}x</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className="grow-x h-full rounded-full bg-brand" style={{ width: `${((value ?? 0) / most) * 100}%` }} /></div>
              </li>
            ))}
        </ul>
        {ipo.sub_updated_at && <p className="mt-2 text-xs text-muted">Updated {indiaTime(ipo.sub_updated_at)}</p>}
      </div>}

      {gmp != null && (
        <div className="mt-4 rounded-xl border border-dashed border-magenta bg-magenta/10 p-3">
          <p className="text-xs font-semibold">Indicative GMP {gmp >= 0 ? "+" : ""}{money(gmp, 0)}{ipo.gmp_percentage != null ? ` (${Number(ipo.gmp_percentage).toFixed(2)}%)` : ""}</p>
          {ipo.gmp_updated_at && <p className="mt-1 text-xs">Updated {indiaTime(ipo.gmp_updated_at)}</p>}
          {/* <a href="https://www.ipoguru.in" target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[11px] font-semibold text-brand"></a> */}
          <p className="mt-1 text-[11px] leading-snug text-muted">Unofficial grey market estimate. Not an official exchange price or guaranteed listing gain.</p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><span className="text-[11px] text-muted">Source: {ipo.source} - {ipo.source_status??"freshness unknown"}{ipo.latest_source_at?` - checked ${indiaTime(ipo.latest_source_at)}`:""}</span>{ipo.info_url && <a href={ipo.info_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand">Official details </a>}</div>
    </article>
  );
}
