import { IpoCard } from "@/components/ipo-card";
import { PageShell } from "@/components/page-shell";
import { SetupNotice } from "@/components/setup-notice";
import { stage, type IpoStage } from "@/lib/core/ipo";
import { getIpos } from "@/lib/market";

export const dynamic = "force-dynamic";

const GROUPS: [IpoStage, string, string][] = [
  ["open", "Open now", "No IPOs are open in our records."],
  ["upcoming", "Coming up", "No upcoming IPOs in our records."],
  ["closed", "Closed, waiting to list", "None waiting to list."],
  ["listed", "Recently listed", "None yet."],
];

export default async function Ipos() {
  const { ipos, saved } = await getIpos();
  return (
    <PageShell title="IPO tracker" intro="Application dates, price bands and how heavily each issue has been bid for. Checked four times a day, so figures are not live.">
      {!saved && <SetupNotice />}
      <div className="panel mb-6 p-4 text-sm">Confirm dates and subscription figures on the NSE or BSE website before you apply.</div>
      {GROUPS.map(([key, title, empty]) => {
        const list = ipos.filter((i) => stage(i) === key).slice(0, key === "listed" ? 6 : 30);
        return (
          <section key={key} className="mb-10">
            <h2 className="mb-4 text-3xl font-bold">{title}</h2>
            {list.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.map((ipo) => <IpoCard key={ipo.id} ipo={ipo} />)}</div> : <p className="text-sm text-muted">{empty}</p>}
          </section>
        );
      })}
    </PageShell>
  );
}
