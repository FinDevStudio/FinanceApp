import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { getPortfolios, getSchemeVariants } from "@/lib/holdings";
import { OverlapTool } from "./tool";

export const dynamic = "force-dynamic";

export default async function OverlapPage() {
  const data = await getPortfolios();
  const variants = await getSchemeVariants(data?.schemes ?? []);
  const choices = variants.map(v => ({ id: `${v.portfolioId ?? "unavailable"}::${v.code}`, portfolioId: v.portfolioId, name: `${v.parentName} · ${v.plan} · ${v.option}`, parentName: v.parentName, plan: v.plan, option: v.option, code: v.code, category: v.category, houseName: v.houseName, available: v.available })).sort((x, y) => x.name.localeCompare(y.name));
  const available = choices.filter(c => c.available);
  const month = data ? new Date(`${data.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "";
  const houses = [...new Set((data?.schemes ?? []).map((s) => s.houseName))].sort();
  const find = (pattern: RegExp, otherwise: number) => available.find((c) => pattern.test(c.name)) ?? available[otherwise];

  return (
    <PageShell title="Fund overlap" intro="Compare shared stock exposure across mutual funds, understand concentration, and explore what changes when you compare a different fund.">
      <div className="mb-4 flex justify-end"><Link href="/overlap/my-portfolio" className="btn rounded-full border border-line">My Portfolio · Upload CAS</Link></div>
      {available.length < 2 ? (
        <div className="panel p-8">
          <p className="font-semibold">No holdings have been loaded on this computer yet.</p>
          <p className="mt-2 text-sm text-muted">Run <code>npm run holdings</code> in the project folder, then reload this page.</p>
        </div>
      ) : (
        <>
          <OverlapTool choices={choices} first={find(/^SBI Large Cap/i, 0)} second={find(/^SBI Flexicap/i, 1)} month={data?.month ?? ""} />
          <p className="mt-3 text-xs text-muted">
            Holdings as of {month}, from {houses.length <= 4 ? houses.join(" and ") : `${houses.length} fund houses`}. {available.length} scheme variants map to share holdings; {choices.length - available.length} available AMFI variants have no comparable local share portfolio yet.
          </p>
        </>
      )}
    </PageShell>
  );
}
