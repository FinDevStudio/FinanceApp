import { PageShell } from "@/components/page-shell";
import { SetupNotice } from "@/components/setup-notice";
import { getIpos } from "@/lib/market";
import { IpoExplorer } from "./ipo-explorer";

export const dynamic = "force-dynamic";

export default async function Ipos() {
  const { ipos, saved } = await getIpos();
  return (
    <PageShell title="IPOs" intro="Dates, subscription numbers and email reminders before an issue closes.">
      {!saved && <SetupNotice />}
      <IpoExplorer ipos={ipos} />
      <p className="mt-4 text-xs text-muted">Dates and subscription figures come from NSE and BSE and can lag. Confirm on the exchange or with your broker before applying.</p>
    </PageShell>
  );
}
