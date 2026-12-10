import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { getCreditCardToolData } from "@/lib/credit-cards/data";
import { CreditCardAlternatives } from "./tool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find Credit Card Alternatives | Fundscope", description: "Compare lower-fee, higher-reward and travel alternatives against your existing card using published facts.", alternates: { canonical: "/credit-cards/alternatives" } };

export default async function AlternativesPage() {
  const { cards, unavailable } = await getCreditCardToolData();
  return <PageShell title="Find credit card alternatives" intro="Compare your existing card with alternatives using fee, category reward and published lounge facts. We show trade-offs instead of naming a universal winner.">
    {unavailable || !cards.length ? <div className="panel p-6"><p className="font-semibold">The card facts are not loaded yet.</p><p className="mt-2 text-sm text-muted">Apply the credit-card migration, then run the CardAdvisor facts update from Admin.</p></div> : <CreditCardAlternatives cards={cards} />}
  </PageShell>;
}
