"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";

type Category = { id: string; slug: string; name: string };
type Article = { id: string; slug: string; title: string; excerpt: string; category_id: string; tags: string[]; status: "draft" | "review" | "published" | "archived"; content_markdown: string; seo_title: string | null; meta_description: string | null; featured_image: string | null; video_search_query: string | null; related_articles: string[]; related_scheme_codes: number[]; related_symbols: string[]; source_references: { title: string; url: string }[]; last_reviewed_at: string | null };
const blank = (): Omit<Article, "id"> => ({ slug: "", title: "", excerpt: "", category_id: "", tags: [], status: "draft", content_markdown: "", seo_title: "", meta_description: "", featured_image: "", video_search_query: "", related_articles: [], related_scheme_codes: [], related_symbols: [], source_references: [], last_reviewed_at: null });

export function LearnEditor() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [article, setArticle] = useState<Article | (Omit<Article, "id"> & { id?: string }) | null>(null);
  const [tagText, setTagText] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [relatedArticleText, setRelatedArticleText] = useState("");
  const [relatedSchemeText, setRelatedSchemeText] = useState("");
  const [relatedSymbolText, setRelatedSymbolText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/admin/articles", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) return setMessage(body.error || "Could not load learning articles.");
    setArticles(body.articles); setCategories(body.categories);
    if (!article && body.categories[0]) setArticle({ ...blank(), category_id: body.categories[0].id });
  }
  useEffect(() => { void load(); }, []);

  function edit(value: Article | null) {
    const next = value ?? { ...blank(), category_id: categories[0]?.id ?? "" };
    setArticle(next); setTagText(next.tags.join(", "));
    setSourceText(next.source_references.map(s => `${s.title} | ${s.url}`).join("\n"));
    setRelatedArticleText(next.related_articles.join(", ")); setRelatedSchemeText(next.related_scheme_codes.join(", ")); setRelatedSymbolText(next.related_symbols.join(", ")); setMessage("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!article) return;
    setBusy(true); setMessage("");
    const sources = sourceText.split(/\r?\n/).map(line => { const split = line.indexOf("|"); return split < 0 ? null : { title: line.slice(0, split).trim(), url: line.slice(split + 1).trim() }; }).filter((v): v is { title: string; url: string } => Boolean(v?.title && v.url));
    const response = await fetch("/api/admin/articles", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...article, tags: tagText.split(",").map(t => t.trim()).filter(Boolean), source_references: sources, related_articles: relatedArticleText.split(",").map(t => t.trim()).filter(Boolean), related_scheme_codes: relatedSchemeText.split(",").map(t => Number(t.trim())).filter(Number.isFinite), related_symbols: relatedSymbolText.split(",").map(t => t.trim()).filter(Boolean) }) });
    const body = await response.json();
    setBusy(false);
    if (!response.ok) return setMessage(body.error || "Could not save the article.");
    setMessage(`Saved “${article.title}” as ${article.status}.`);
    await load();
    if (!article.id && body.article?.id) setArticle({ ...article, id: body.article.id, source_references: sources, tags: tagText.split(",").map(t => t.trim()).filter(Boolean) });
  }

  const set = (key: keyof Article, value: unknown) => setArticle(a => a ? { ...a, [key]: value } as typeof a : a);
  return <PageShell title="Learning content" intro="Write and review articles. Draft and review records are private; publishing requires a review date and at least one source." action={<Link href="/admin" className="btn border border-line">Back to admin</Link>}>
    <div className="grid gap-5 xl:grid-cols-[minmax(15rem,0.8fr)_minmax(30rem,1.5fr)]">
      <section className="panel p-4">
        <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Articles</h2><button type="button" onClick={() => edit(null)} className="btn border border-line px-3 py-2">New</button></div>
        <ul className="mt-3 divide-y divide-line">{articles.map(item => <li key={item.id}>
          <button type="button" onClick={() => edit(item)} className={`w-full py-3 text-left ${article?.id === item.id ? "text-brand" : ""}`}><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-xs uppercase text-muted">{item.status} · {item.slug}</span></button>
        </li>)}</ul>
      </section>
      <form onSubmit={save} className="panel space-y-4 p-5">
        {!article ? <p>Loading categories…</p> : <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">Title<input className="field mt-1" required value={article.title} onChange={e => set("title", e.target.value)} /></label>
            <label className="text-sm font-semibold">Slug<input className="field mt-1" required value={article.slug} onChange={e => set("slug", e.target.value)} placeholder="what-is-a-mutual-fund" /></label>
          </div>
          <label className="block text-sm font-semibold">Category<select className="field mt-1" required value={article.category_id} onChange={e => set("category_id", e.target.value)}>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="block text-sm font-semibold">Summary<textarea className="field mt-1" required rows={2} value={article.excerpt} onChange={e => set("excerpt", e.target.value)} /></label>
          <label className="block text-sm font-semibold">Article body <span className="font-normal text-muted">(plain text, ## headings and - lists)</span><textarea className="field mt-1 font-normal" required rows={18} value={article.content_markdown} onChange={e => set("content_markdown", e.target.value)} /></label>
          <label className="block text-sm font-semibold">Tags, comma separated<input className="field mt-1 font-normal" value={tagText} onChange={e => setTagText(e.target.value)} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">SEO title<input className="field mt-1 font-normal" maxLength={180} value={article.seo_title ?? ""} onChange={e => set("seo_title", e.target.value)} /></label>
            <label className="text-sm font-semibold">Meta description<input className="field mt-1 font-normal" maxLength={320} value={article.meta_description ?? ""} onChange={e => set("meta_description", e.target.value)} /></label>
          </div>
          <label className="block text-sm font-semibold">Official references <span className="font-normal text-muted">(one per line: title | https://…)</span><textarea className="field mt-1 font-normal" rows={4} value={sourceText} onChange={e => setSourceText(e.target.value)} /></label>
          <label className="block text-sm font-semibold">Featured image URL<input className="field mt-1 font-normal" value={article.featured_image ?? ""} onChange={e => set("featured_image", e.target.value)} placeholder="https://…" /></label>
          <label className="block text-sm font-semibold">YouTube search phrase<input className="field mt-1 font-normal" value={article.video_search_query ?? ""} onChange={e => set("video_search_query", e.target.value)} placeholder="Specific educational video topic" /></label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-semibold">Related article slugs<input className="field mt-1 font-normal" value={relatedArticleText} onChange={e => setRelatedArticleText(e.target.value)} /></label>
            <label className="text-sm font-semibold">AMFI scheme codes<input className="field mt-1 font-normal" value={relatedSchemeText} onChange={e => setRelatedSchemeText(e.target.value)} /></label>
            <label className="text-sm font-semibold">Stock symbols<input className="field mt-1 font-normal" value={relatedSymbolText} onChange={e => setRelatedSymbolText(e.target.value)} /></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">Last reviewed<input type="date" className="field mt-1 font-normal" value={article.last_reviewed_at ?? ""} onChange={e => set("last_reviewed_at", e.target.value || null)} /></label>
            <label className="text-sm font-semibold">Status<select className="field mt-1" value={article.status} onChange={e => set("status", e.target.value)}>{["draft", "review", "published", "archived"].map(s => <option key={s}>{s}</option>)}</select></label>
          </div>
          <button disabled={busy} className="btn-primary">{busy ? "Saving…" : "Save article"}</button>
        </>}
        {message && <p role="status" className="rounded-xl bg-canvas p-3 text-sm">{message}</p>}
      </form>
    </div>
  </PageShell>;
}
