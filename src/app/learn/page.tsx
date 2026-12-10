import Link from "next/link";
import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { EducationalVideos } from "@/components/educational-videos";
import { getLearnIndex } from "@/lib/learn";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Learn Investing: Guides to Funds, ETFs and IPOs | Fundscope",
  description: "Plain-language guides to investing, mutual funds, ETFs, stocks and IPOs, with links to official investor resources.",
  alternates: { canonical: "/learn" },
};

export default async function Learn() {
  const { categories, articles } = await getLearnIndex();
  const videoArticles = articles.filter(article => article.video_search_query).slice(0, 3);
  return <PageShell title="Learn Investing" intro="Clear, source-backed guides to investment concepts. Learn at your own pace; every article is public.">
    {!articles.length && <div className="panel p-6"><p className="font-semibold">Learning articles are being prepared.</p><p className="mt-2 text-sm text-muted">Apply the learning-centre migration to publish the reviewed starter guides.</p></div>}
    {videoArticles.length > 0 && <section className="mb-8" aria-labelledby="learn-watch-listen">
      <div className="mb-3"><h2 id="learn-watch-listen" className="font-display text-2xl font-bold">Watch &amp; listen</h2><p className="text-sm text-muted">Video recommendations paired with our most popular guides.</p></div>
      <div className="grid items-start gap-4 lg:grid-cols-3">{videoArticles.map(article => <div key={article.id} className="min-w-0"><EducationalVideos slug={article.slug} articleTitle={article.title} /><Link href={`/learn/${article.slug}`} className="mt-2 block text-sm font-semibold text-brand underline">Read: {article.title}</Link></div>)}</div>
    </section>}
    <div className="space-y-8">
      {categories.map(category => {
        const entries = articles.filter(a => a.category_id === category.id);
        if (!entries.length) return null;
        return <section key={category.id} aria-labelledby={`learn-${category.slug}`}>
          <div className="mb-3"><h2 id={`learn-${category.slug}`} className="font-display text-2xl font-bold">{category.name}</h2><p className="text-sm text-muted">{category.description}</p></div>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{entries.map(article => <li key={article.id} className="panel p-5">
            <Link href={`/learn/${article.slug}`} className="text-lg font-bold hover:text-brand">{article.title}</Link>
            <p className="mt-2 text-sm text-muted">{article.excerpt}</p>
            <Link href={`/learn/${article.slug}`} className="mt-4 inline-block text-sm font-semibold text-brand">Read guide →</Link>
          </li>)}</ul>
        </section>;
      })}
    </div>
  </PageShell>;
}
