import { PageShell } from "@/components/page-shell";
import { getPortfolios, getSchemeVariants } from "@/lib/holdings";
import { OverlapTool } from "./tool";

export const dynamic = "force-dynamic";

export default async function OverlapPage() {
  const data = await getPortfolios();
  const variants = await getSchemeVariants(data?.schemes ?? []);
  const choices = variants.map(v => ({ id: `${v.portfolioId ?? "unavailable"}::${v.code}`, portfolioId: v.portfolioId, name: `${v.parentName} · ${v.plan} · ${v.option}`, parentName: v.parentName, plan: v.plan, option: v.option, code: v.code, category: v.category, houseName: v.houseName, available: v.available, reportingDate: v.reportingDate ?? null, sourceUrl: v.sourceUrl ?? null })).sort((x, y) => x.name.localeCompare(y.name));
  const available = choices.filter(c => c.available);
  const month = data?.month ? new Date(`${data.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "unavailable";
  const houses = [...new Set((data?.schemes ?? []).map((s) => s.houseName))].sort();
  const find = (pattern: RegExp, otherwise: number) => available.find((c) => pattern.test(c.name)) ?? available[otherwise];

  return (
    <PageShell title="Fund overlap" intro="See how many of the same shares your funds hold.">
      {available.length < 2 ? (
        <div className="panel p-8">
            <p className="font-semibold">No shared holdings snapshot is available yet.</p>
            <p className="mt-2 text-sm text-muted">Run <code>npm run holdings</code> for a month, then publish it with <code>npm run holdings:publish -- YYYY-MM</code>. The Supabase migrations must be applied first.</p>
        </div>
      ) : (
        <>
          <OverlapTool choices={choices} first={find(/^SBI Large Cap/i, 0)} second={find(/^SBI Flexicap/i, 1)} month={data?.month ?? ""} />
          <p className="mt-3 text-xs text-muted">
            Newest holdings report: {month}, read from {data?.source ?? "no source"}. {houses.length <= 4 ? houses.join(" and ") : `${houses.length} fund houses`} are represented. {available.length} scheme variants have comparable equity holdings; {choices.length - available.length} AMFI variants currently have no usable equity snapshot. Reporting dates can differ by selected fund.
          </p>
        </>
      )}
    </PageShell>
  );
}
