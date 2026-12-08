import { FundExplorer } from "@/components/fund-explorer";
import { PageShell } from "@/components/page-shell";
import { getFunds } from "@/lib/funds";

export const dynamic = "force-dynamic";

export default async function Funds() {
  const { funds, updatedAt, totalCount, error } = await getFunds();
  return (
    <PageShell title="Find a fund" intro={`${totalCount ? `Search ${totalCount.toLocaleString("en-IN")} fund options` : "Search funds"} by name, fund house, category or ISIN. Open one to see its price history and set alerts.`}>
      {error && <p role="alert" className="mb-4 rounded-xl bg-marigold p-4 text-sm font-medium">{error}</p>}
      <FundExplorer initialFunds={funds} updatedAt={updatedAt} />
    </PageShell>
  );
}
