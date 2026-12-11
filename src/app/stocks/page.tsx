import { PageShell } from "@/components/page-shell";
import { StockExplorer } from "./explorer";

export default function Stocks() {
  return (
    <PageShell title="Stocks" intro="Price, past year chart and company results for shares listed on BSE.">
      <StockExplorer />
    </PageShell>
  );
}
