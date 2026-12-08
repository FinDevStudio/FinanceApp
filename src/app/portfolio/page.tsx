import { PageShell } from "@/components/page-shell";
import { getPortfolios, getSchemeVariants } from "@/lib/holdings";
import { PortfolioLab } from "./portfolio-lab";

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  const data = await getPortfolios();
  const variants = await getSchemeVariants(data?.schemes ?? []);
  const missingEquityCount = variants.filter(v=>!v.available && /equity|hybrid/i.test(v.category)).length;
  const initial: typeof variants = [];
  const seenPortfolios = new Set<string>();
  for(const v of variants) if(v.available && v.portfolioId && !seenPortfolios.has(v.portfolioId)){initial.push(v);seenPortfolios.add(v.portfolioId);if(initial.length===2)break;}
  const choices = initial.map(v => ({ code:v.code,id:v.id,label:`${v.parentName} · ${v.plan} · ${v.option}`,parent:v.parentName,available:true }));
  return <PageShell title="Portfolio visualizer" intro="Explore how your selected funds combine, test hypothetical contributions, and review data-backed portfolio alerts.">
    {choices.length < 2 ? <section className="panel p-6"><h2 className="font-semibold">Fund holdings are not available yet</h2><p className="mt-2 text-sm text-muted">Load the monthly holdings data and AMFI scheme map, then return to this page.</p></section> : <PortfolioLab choices={choices} month={data?.month ?? ""} missingEquityCount={missingEquityCount} />}
  </PageShell>;
}
