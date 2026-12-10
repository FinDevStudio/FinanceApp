import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { CREDIT_CARD_GUIDES, getCreditCardGuide } from "@/lib/credit-cards/guides";

type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return CREDIT_CARD_GUIDES.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const guide = getCreditCardGuide(slug);
  if (!guide) return { title: "Credit card guide not found | Fundscope", robots: { index: false, follow: false } };
  return { title: guide.seoTitle, description: guide.description, alternates: { canonical: `/credit-cards/learn/${guide.slug}` }, openGraph: { type: "article", title: guide.seoTitle, description: guide.description, url: `/credit-cards/learn/${guide.slug}` }, twitter: { card: "summary", title: guide.seoTitle, description: guide.description } };
}

export default async function CreditCardGuidePage({ params }: Props) {
  const { slug } = await params;
  const guide = getCreditCardGuide(slug);
  if (!guide) notFound();
  const origin = (process.env.APP_URL || "").replace(/\/$/, "");
  const article = { "@context": "https://schema.org", "@type": "Article", headline: guide.title, description: guide.description, dateModified: guide.reviewed, author: { "@type": "Organization", name: "Fundscope" }, mainEntityOfPage: origin ? `${origin}/credit-cards/learn/${guide.slug}` : undefined };
  const breadcrumb = origin ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: origin }, { "@type": "ListItem", position: 2, name: "Credit Cards", item: `${origin}/credit-cards` }, { "@type": "ListItem", position: 3, name: "Learn", item: `${origin}/credit-cards/learn` }, { "@type": "ListItem", position: 4, name: guide.title, item: `${origin}/credit-cards/learn/${guide.slug}` }] } : null;
  return <PageShell title={guide.title} intro={guide.excerpt}>
    <article className="panel mx-auto max-w-3xl p-6 md:p-10"><nav className="mb-6 text-sm text-muted"><Link href="/credit-cards" className="underline">Credit cards</Link> / <Link href="/credit-cards/learn" className="underline">Learning Centre</Link></nav>
      <div className="space-y-6">{guide.sections.map((section) => <section key={section.heading}><h2 className="font-display text-xl font-bold">{section.heading}</h2>{section.paragraphs?.map((paragraph, index) => <p key={index} className="mt-3 text-base leading-7">{paragraph}</p>)}{section.bullets && <ul className="mt-3 list-disc space-y-2 pl-6 text-base leading-7">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}</section>)}</div>
      <section className="mt-8 border-t border-line pt-5"><h2 className="text-lg font-bold">Official references and further reading</h2><ul className="mt-2 list-disc space-y-2 pl-5 text-sm">{guide.sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-brand underline">{source.title}</a></li>)}</ul><p className="mt-4 text-xs text-muted">Last reviewed {guide.reviewed}. Financial terms and regulations may change; confirm current information with the issuer and regulator. Educational information only, not personalised financial, legal or debt advice.</p></section>
    </article>
    {article && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(article).replace(/</g, "\\u003c") }} />}
    {breadcrumb && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb).replace(/</g, "\\u003c") }} />}
  </PageShell>;
}
