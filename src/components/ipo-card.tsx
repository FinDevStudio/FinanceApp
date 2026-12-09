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
  return s === "listed" ? "Listed" : s === "closed" ? "Applications closed" : "Dates not announced";
}

export function IpoCard({ ipo }: { ipo: Ipo }) {
  const low = num(ipo.price_min), high = num(ipo.price_max), premium = num(ipo.rumoured_premium);
  const bids = [["Institutions (QIB)", num(ipo.sub_qib)], ["Non-institutional (NII)", num(ipo.sub_nii)], ["Retail", num(ipo.sub_retail)], ["Overall", num(ipo.sub_total)]] as const;
  const most = Math.max(1, ...bids.map(([, v]) => v ?? 0));
  const open = stage(ipo) === "open";

  return (
    <article className="panel flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xl font-bold leading-tight">{ipo.name}</h3>
        <span className="shrink-0 rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-muted">{ipo.kind}</span>
      </div>
      <p className={`mt-2 w-fit rounded-full px-3 py-1 text-sm font-semibold ${open ? "bg-marigold text-night" : "bg-canvas text-ink"}`}>{deadline(ipo)}</p>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {([
          ["Opens", day(ipo.open_date, false)], ["Closes", day(ipo.close_date, false)],
          ["Allotment", day(ipo.allotment_date, false)], ["Listing", day(ipo.listing_date, false)],
          ["Price band", high == null ? "Not announced" : low === high || low == null ? money(high, 0) : `${money(low, 0)} to ${money(high, 0)}`],
          ["Lot size", ipo.lot_size ? `${ipo.lot_size} shares` : "Not announced"],
        ] as const).map(([term, value]) => (
          <div key={term}><dt className="text-xs text-muted">{term}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>

      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-semibold">Times subscribed</p>
        {bids.every(([, v]) => v == null) ? <p className="mt-1 text-sm text-muted">No figures yet.</p> : (
          <ul className="mt-2 space-y-2">
            {bids.map(([name, value]) => (
              <li key={name} className="text-xs">
                <div className="flex justify-between"><span className="text-muted">{name}</span><span className="font-semibold tabular-nums">{value == null ? "Not available" : `${value.toFixed(2)}x`}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className="grow-x h-full rounded-full bg-brand" style={{ width: `${((value ?? 0) / most) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
        {ipo.sub_updated_at && <p className="mt-2 text-xs text-muted">Updated {indiaTime(ipo.sub_updated_at)}</p>}
      </div>

      {premium != null && (
        <div className="mt-4 rounded-xl border border-dashed border-magenta bg-magenta/10 p-3">
          <p className="text-xs font-semibold">Rumoured price (unofficial grey market)</p>
          <p className="font-display text-2xl font-bold tabular-nums">{high == null ? `${premium >= 0 ? "+" : ""}${money(premium, 0)}` : money(high + premium, 0)}</p>
          <p className="text-xs">Grey market premium {premium >= 0 ? "+" : ""}{money(premium, 0)}{ipo.rumoured_updated_at && `, noted ${indiaTime(ipo.rumoured_updated_at)}`}</p>
          <p className="mt-1 text-[11px] leading-snug text-muted">Unverified and unregulated. SEBI says it should not be treated as a guide to the listing price.</p>
        </div>
      )}
      {ipo.info_url && <a href={ipo.info_url} target="_blank" rel="noopener noreferrer" className="mt-4 text-sm font-semibold text-brand">Official details</a>}
    </article>
  );
}
