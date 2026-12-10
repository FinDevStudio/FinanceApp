import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { CreditCardExplorer } from "./explorer";
import { getCreditCards } from "@/lib/credit-cards/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Compare Credit Cards in India | Fundscope",
  description: "Research Indian credit card fees, published rewards, lounge access and eligibility. Compare cards and estimate rewards with transparent assumptions.",
  alternates: { canonical: "/credit-cards" },
  openGraph: { title: "Credit Card Intelligence Centre | Fundscope", description: "Compare source-backed Indian credit card costs and rewards.", url: "/credit-cards", type: "website" },
};

export default async function CreditCardsPage() {
  const result = await getCreditCards();
  return <PageShell title="Credit Card Intelligence Centre" intro="Research published card facts, compare costs and rewards, and find options that fit your spending. All research tools work without an account.">
    <CreditCardExplorer cards={result.cards} unavailable={result.unavailable} />
    <p className="mt-8 rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Fees, rewards, exclusions and issuer terms can change. Confirm current conditions on the issuer’s own documents before applying. Fundscope is an independent research tool, not an issuer or financial adviser. Never enter a card number, CVV, OTP or bank login into this site.</p>
  </PageShell>;
}
