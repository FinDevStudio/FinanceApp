import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { getCreditCardToolData } from "@/lib/credit-cards/data";
import { CreditCardSpendingTool } from "../spending-tool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Credit Card Rewards Calculator | Fundscope", description: "Estimate credit card rewards from published category rates, fees and known limitations.", alternates: { canonical: "/credit-cards/calculator" } };
type Props = { searchParams: Promise<{ card?: string }> };

export default async function CreditCardCalculator({ searchParams }: Props) {
  const [{ cards, unavailable }, params] = await Promise.all([getCreditCardToolData(), searchParams]);
  const initialCard = typeof params.card === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.card) ? params.card : "";
  return <PageShell title="Rewards and fee calculator" intro="Estimate returns from your monthly spend using the selected card’s published rates. Unknown caps, merchant conditions and fees stay visible.">
    {unavailable || !cards.length ? <div className="panel p-6"><p className="font-semibold">The card facts are not loaded yet.</p><p className="mt-2 text-sm text-muted">Apply the credit-card migration, then run the CardAdvisor facts update from Admin.</p></div> : <CreditCardSpendingTool cards={cards} mode="calculator" initialCard={initialCard} />}
  </PageShell>;
}
