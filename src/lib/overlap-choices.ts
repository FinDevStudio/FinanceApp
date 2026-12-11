import { getPortfolios, getSchemeVariants } from "@/lib/holdings";

export type Choice = { id: string; portfolioId: string | null; name: string; parentName: string; plan: string; option: string; code: string; category: string; houseName: string; available: boolean; reportingDate?: string | null; sourceUrl?: string | null };

let kept: { schemes: unknown; choices: Choice[] } | null = null;

/** Every AMFI plan and option, kept on the server: there are far too many to send to a browser. */
export async function getChoices() {
  const data = await getPortfolios();
  if (!kept || kept.schemes !== (data?.schemes ?? null)) {
    const variants = await getSchemeVariants(data?.schemes ?? []);
    const choices = variants.map((v) => ({ id: `${v.portfolioId ?? "unavailable"}::${v.code}`, portfolioId: v.portfolioId, name: `${v.parentName} · ${v.plan} · ${v.option}`, parentName: v.parentName, plan: v.plan, option: v.option, code: v.code, category: v.category, houseName: v.houseName, available: v.available, reportingDate: v.reportingDate ?? null, sourceUrl: v.sourceUrl ?? null }))
      .sort((x, y) => x.name.localeCompare(y.name));
    kept = { schemes: data?.schemes ?? null, choices };
  }
  return { data, choices: kept.choices };
}

/** Funds whose name holds every word typed. Ones with holdings come first, Direct Growth before the rest. */
export function searchChoices(choices: Choice[], query: string, limit = 20) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rank = (c: Choice) => (c.available ? 0 : 4) + (c.plan === "Direct" ? 0 : 2) + (/growth/i.test(c.option) ? 0 : 1);
  return choices.filter((c) => { const text = `${c.name} ${c.code}`.toLowerCase(); return words.every((w) => text.includes(w)); })
    .sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}
