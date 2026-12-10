import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { articleBlocks, getLearnIndex, getPublishedArticle } from "@/lib/learn";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublishedArticle(slug);
  if (!article) return { title: "Guide not found | Fundscope", robots: { index: false, follow: false } };
  const title = article.seo_title || `${article.title} | Fundscope`;
  const description = article.meta_description || article.excerpt;
  return {
    title, description,
    alternates: { canonical: `/learn/${article.slug}` },
    openGraph: { type: "article", title, description, url: `/learn/${article.slug}`, publishedTime: article.published_at ?? undefined, modifiedTime: article.last_reviewed_at ?? undefined, images: article.featured_image ? [{ url: article.featured_image, alt: article.title }] : undefined },
    twitter: { card: article.featured_image ? "summary_large_image" : "summary", title, description, images: article.featured_image ? [article.featured_image] : undefined },
  };
}

export default async function LearnArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await getPublishedArticle(slug);
  if (!article) notFound();
  const blocks = articleBlocks(article.content_markdown);
  const { articles } = await getLearnIndex();
  const related = article.related_articles.map(id => articles.find(a => a.slug === id)).filter((a): a is NonNullable<typeof a> => Boolean(a));
  const origin = process.env.APP_URL?.replace(/\/$/, "");
  const structured = {
    "@context": "https://schema.org", "@type": "Article", headline: article.title,
    description: article.meta_description || article.excerpt,
    datePublished: article.published_at ?? undefined, dateModified: article.last_reviewed_at ?? article.published_at ?? undefined,
    image: article.featured_image ? [article.featured_image] : undefined,
    mainEntityOfPage: origin ? { "@type": "WebPage", "@id": `${origin}/learn/${article.slug}` } : undefined,
    author: { "@type": "Organization", name: "Fundscope" },
  };
  const breadcrumbs = origin ? { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: origin },
    { "@type": "ListItem", position: 2, name: "Learn Investing", item: `${origin}/learn` },
    ...(article.category ? [{ "@type": "ListItem", position: 3, name: article.category.name, item: `${origin}/learn#learn-${article.category.slug}` }] : []),
    { "@type": "ListItem", position: article.category ? 4 : 3, name: article.title, item: `${origin}/learn/${article.slug}` },
  ] } : null;
  return <PageShell title={article.title} intro={article.excerpt}>
    <article className="panel mx-auto max-w-3xl p-6 md:p-10">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted"><Link href="/learn" className="hover:text-brand">Learn Investing</Link>{article.category && <> / <Link href={`/learn#learn-${article.category.slug}`} className="hover:text-brand">{article.category.name}</Link></>}</nav>
      <div className="mb-6 flex flex-wrap gap-2">{article.tags.map(tag => <span key={tag} className="rounded-full bg-canvas px-3 py-1 text-xs text-muted">{tag}</span>)}</div>
      <div className="space-y-4">
        {blocks.map((block, index) => block.type === "heading"
          ? block.level === 2 ? <h2 key={index} className="pt-4 font-display text-2xl font-bold">{block.text}</h2> : <h3 key={index} className="pt-3 text-xl font-bold">{block.text}</h3>
          : block.type === "list" ? <ul key={index} className="list-disc space-y-2 pl-6 text-base leading-7">{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
          : <p key={index} className="text-base leading-7">{block.text}</p>)}
      </div>
      <p className="mt-8 border-t border-line pt-4 text-xs text-muted">Last reviewed {article.last_reviewed_at ?? "date not recorded"}. Educational information only; verify current scheme and offer documents before making decisions.</p>
      {article.source_references.length > 0 && <section className="mt-6" aria-labelledby="article-sources"><h2 id="article-sources" className="text-lg font-bold">Sources and further reading</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{article.source_references.map((source, i) => <li key={`${source.url}-${i}`}><a href={source.url} target={source.url.startsWith("https://") ? "_blank" : undefined} rel={source.url.startsWith("https://") ? "noopener noreferrer" : undefined} className="text-brand underline">{source.title}</a></li>)}</ul></section>}
      {related.length > 0 && <section className="mt-6" aria-labelledby="related-articles"><h2 id="related-articles" className="text-lg font-bold">Related guides</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{related.map(item => <li key={item.slug}><Link className="text-brand underline" href={`/learn/${item.slug}`}>{item.title}</Link></li>)}</ul></section>}
      {article.related_scheme_codes.length > 0 && <section className="mt-6" aria-labelledby="related-funds"><h2 id="related-funds" className="text-lg font-bold">Related fund research</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{article.related_scheme_codes.map(code => <li key={code}><Link className="text-brand underline" href={`/funds/${code}`}>AMFI scheme {code}</Link></li>)}</ul></section>}
    </article>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }} />
    {breadcrumbs && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs).replace(/</g, "\\u003c") }} />}
  </PageShell>;
}
