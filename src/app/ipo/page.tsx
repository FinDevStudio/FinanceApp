import { PageShell } from "@/components/page-shell";
import { SetupNotice } from "@/components/setup-notice";
import { getIpos } from "@/lib/market";
import { IpoExplorer } from "./ipo-explorer";

export const dynamic = "force-dynamic";

export default async function Ipos() {
  const { ipos, saved } = await getIpos();
  return (
    <PageShell title="IPO tracker" intro="Follow public issues from announcement through exchange-confirmed listing. Figures are timestamped and may not be live.">
      {!saved && <SetupNotice />}
      <div className="panel mb-6 p-4 text-sm">Confirm dates, subscription figures and listing status on the exchange before acting. Expected listing dates do not confirm that trading has begun.</div>
      <IpoExplorer ipos={ipos} />
    </PageShell>
  );
}
