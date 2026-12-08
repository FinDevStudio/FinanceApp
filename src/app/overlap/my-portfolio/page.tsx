import { PageShell } from "@/components/page-shell";
import { MyCasPortfolio } from "./tool";

export const dynamic = "force-dynamic";

export default function MyPortfolioPage() {
  return <PageShell title="My portfolio" intro="Your statement snapshots, fund identities and data quality in one place. Portfolio values and analysis appear when the statement provides validated balances and transactions.">
    <MyCasPortfolio />
  </PageShell>;
}
