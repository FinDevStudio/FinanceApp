import { PageShell } from "@/components/page-shell";
import { isGoldScheme } from "@/lib/core/amfi";
import { createClient } from "@/lib/supabase/server";
import { GoldFundList, type GoldFund } from "./list";

export const dynamic = "force-dynamic";

export default async function GoldFunds() {
  const db = await createClient();
  const { data, error } = db
    ? await db.from("mutual_fund_schemes").select("scheme_code,scheme_name,nav,nav_date,plan_type,option_type").ilike("scheme_name", "%gold%").order("scheme_name").limit(1000)
    : { data: null, error: true };
  const newest = (data ?? []).reduce((max, f) => (f.nav_date && f.nav_date > max ? f.nav_date : max), "");
  // Funds that have stopped publishing a price are left out.
  const cutoff = newest ? new Date(Date.parse(newest) - 30 * 86_400_000).toISOString().slice(0, 10) : "";
  const funds: GoldFund[] = (data ?? []).filter((f) => isGoldScheme(f.scheme_name) && f.nav_date && f.nav_date >= cutoff);

  return (
    <PageShell title="Gold funds and ETFs" intro="Buy gold through the market instead of a shop. Each one has the same price history and email alerts as any other fund.">
      {error && <p role="alert" className="mb-4 rounded-xl bg-marigold p-4 text-sm font-medium">Fund data is not available. Check the database connection.</p>}
      <GoldFundList funds={funds} />
    </PageShell>
  );
}
