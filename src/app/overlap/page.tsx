import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { getChoices } from "@/lib/overlap-choices";
import { OverlapTool } from "./tool";

export const dynamic = "force-dynamic";

export default async function OverlapPage({ searchParams }: { searchParams: Promise<{ codes?: string }> }) {
  const { data, choices } = await getChoices();
  const available = choices.filter(c => c.available);
  const month = data?.month ? new Date(`${data.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "unavailable";
  const houses = [...new Set((data?.schemes ?? []).map((s) => s.houseName))].sort();
  const find = (pattern: RegExp, otherwise: number) => available.find((c) => pattern.test(c.name)) ?? available[otherwise];
  const codes = ((await searchParams).codes ?? "").split(",").filter(Boolean).slice(0, 8);
  const asked = codes.flatMap((code) => available.find((c) => c.code === code) ?? []);
  const initial = asked.length >= 2 ? asked : [find(/^SBI Large Cap.*Direct.*Growth/i, 0), find(/^SBI Flexicap.*Direct.*Growth/i, 1)];

  return (
    <PageShell title="Fund overlap" intro="See how many of the same shares your funds hold.">
      {available.length < 2 ? (
        <div className="panel p-8">
            <p className="font-semibold">No shared holdings snapshot is available yet.</p>
            <p className="mt-2 text-sm text-muted">Run <code>npm run holdings</code> for a month, then publish it with <code>npm run holdings:publish -- YYYY-MM</code>. The Supabase migrations must be applied first.</p>
        </div>
      ) : (
        <>
          <p className="mb-4 text-sm"><Link href="/overlap/my-portfolio" className="font-semibold text-brand">Check your own funds from a CAS statement</Link></p>
          <OverlapTool initial={initial} />
          <p className="mt-3 text-xs text-muted">
            Newest holdings report: {month}, read from {data?.source ?? "no source"}. {houses.length <= 4 ? houses.join(" and ") : `${houses.length} fund houses`} are represented. {available.length} scheme variants have comparable equity holdings; {choices.length - available.length} AMFI variants currently have no usable equity snapshot. Reporting dates can differ by selected fund.
          </p>
        </>
      )}
    </PageShell>
  );
}
