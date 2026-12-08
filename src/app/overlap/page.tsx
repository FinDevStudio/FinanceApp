import { PageShell } from "@/components/page-shell";
import { getPortfolios, holdsShares } from "@/lib/holdings";
import { OverlapTool } from "./tool";

export const dynamic = "force-dynamic";

export default async function OverlapPage() {
  const data = await getPortfolios();
  const choices = (data?.schemes ?? []).filter(holdsShares).map((s) => ({ id: s.id, name: s.name })).sort((x, y) => x.name.localeCompare(y.name));
  const month = data ? new Date(`${data.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "";
  const houses = [...new Set((data?.schemes ?? []).map((s) => s.houseName))].sort();
  const find = (pattern: RegExp, otherwise: number) => choices.find((c) => pattern.test(c.name)) ?? choices[otherwise];

  return (
    <PageShell title="Fund overlap" intro="See how much of two funds is the same companies, so you don't pay twice for one portfolio.">
      {choices.length < 2 ? (
        <div className="panel p-8">
          <p className="font-semibold">No holdings have been loaded on this computer yet.</p>
          <p className="mt-2 text-sm text-muted">Run <code>npm run holdings</code> in the project folder, then reload this page.</p>
        </div>
      ) : (
        <>
          <OverlapTool choices={choices} first={find(/^SBI Large Cap/i, 0)} second={find(/^SBI Flexicap/i, 1)} />
          <p className="mt-3 text-xs text-muted">
            Holdings as of {month}, from {houses.length <= 4 ? houses.join(" and ") : `${houses.length} fund houses`}. {choices.length} funds that hold shares can be compared.
          </p>
        </>
      )}
    </PageShell>
  );
}
