import Link from "next/link";
import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { CREDIT_CARD_GUIDES } from "@/lib/credit-cards/guides";

export const metadata: Metadata = { title: "Credit Card Learning Centre | Fundscope", description: "Plain-language guides to credit card fees, bills, rewards, credit history and responsible use, with official references.", alternates: { canonical: "/credit-cards/learn" }, openGraph: { title: "Credit Card Learning Centre | Fundscope", description: "Learn how credit cards, fees and rewards work.", url: "/credit-cards/learn" } };

export default function CreditCardLearnPage() {
  return <PageShell title="Credit Card Learning Centre" intro="Understand card costs, statements, rewards and risks with concise guides linked to official references.">
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{CREDIT_CARD_GUIDES.map((guide) => <li key={guide.slug} className="panel flex flex-col p-5"><Link href={`/credit-cards/learn/${guide.slug}`} className="text-lg font-bold hover:text-brand">{guide.title}</Link><p className="mt-2 text-sm text-muted">{guide.excerpt}</p><Link href={`/credit-cards/learn/${guide.slug}`} className="mt-auto pt-4 text-sm font-semibold text-brand underline">Read guide</Link></li>)}</ul>
  </PageShell>;
}
