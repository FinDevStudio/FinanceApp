import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { getCreditCardToolData } from "@/lib/credit-cards/data";
import { CreditCardSpendingTool } from "../spending-tool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find a Credit Card for Your Spending | Fundscope", description: "Compare Indian credit cards against your monthly spending, preferred rewards and annual fee budget with transparent estimates.", alternates: { canonical: "/credit-cards/finder" } };

export default async function CreditCardFinder() {
  const { cards, unavailable } = await getCreditCardToolData();
  return <PageShell title="Find a card for your spending" intro="Tell us about your spending and preferences. We explain every match and only estimate rewards where published rules support the calculation.">
    {unavailable || !cards.length ? <div className="panel p-6"><p className="font-semibold">The card facts are not loaded yet.</p><p className="mt-2 text-sm text-muted">Apply the credit-card migration, then run the CardAdvisor facts update from Admin.</p></div> : <CreditCardSpendingTool cards={cards} mode="finder" />}
  </PageShell>;
}
