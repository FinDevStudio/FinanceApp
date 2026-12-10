import { createClient } from "@/lib/supabase/server";

export type LearnCategory = { id: string; slug: string; name: string; description: string; sort_order: number };
export type SourceReference = { title: string; url: string };
export type LearnArticle = {
  id: string; slug: string; title: string; excerpt: string; category_id: string; tags: string[];
  status: "draft" | "review" | "published" | "archived"; content_markdown: string;
  seo_title: string | null; meta_description: string | null; featured_image: string | null; video_search_query: string | null;
  related_articles: string[]; related_scheme_codes: number[]; related_symbols: string[];
  source_references: SourceReference[]; published_at: string | null; last_reviewed_at: string | null;
  category?: LearnCategory;
};

export async function getLearnIndex() {
  const db = await createClient();
  if (!db) return { categories: [] as LearnCategory[], articles: [] as LearnArticle[] };
  const [categories, articles] = await Promise.all([
    db.from("learn_categories").select("id,slug,name,description,sort_order").order("sort_order"),
    db.from("learn_articles").select("*").eq("status", "published").order("published_at", { ascending: false }).limit(500),
  ]);
  if (categories.error || articles.error) return { categories: [] as LearnCategory[], articles: [] as LearnArticle[] };
  const cats = (categories.data ?? []) as LearnCategory[];
  const byId = new Map(cats.map(c => [c.id, c]));
  return { categories: cats, articles: ((articles.data ?? []) as LearnArticle[]).map(a => ({ ...a, category: byId.get(a.category_id) })) };
}

export async function getPublishedArticle(slug: string) {
  const db = await createClient();
  if (!db) return null;
  const { data, error } = await db.from("learn_articles").select("*").eq("slug", slug).eq("status", "published").maybeSingle();
  if (error || !data) return null;
  const { data: category } = await db.from("learn_categories").select("id,slug,name,description,sort_order").eq("id", data.category_id).maybeSingle();
  return { ...data, category: category ?? undefined } as LearnArticle;
}

export function articleBlocks(markdown: string) {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const blocks: ({ type: "heading"; level: number; text: string } | { type: "list"; items: string[] } | { type: "paragraph"; text: string })[] = [];
  let paragraph: string[] = [], items: string[] = [];
  const flushParagraph = () => { if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") }); paragraph = []; };
  const flushItems = () => { if (items.length) blocks.push({ type: "list", items }); items = []; };
  for (const line of lines) {
    const heading = /^(#{2,3})\s+(.+)$/.exec(line.trim());
    const item = /^\s*[-*]\s+(.+)$/.exec(line);
    if (heading) { flushParagraph(); flushItems(); blocks.push({ type: "heading", level: heading[1].length, text: heading[2] }); }
    else if (item) { flushParagraph(); items.push(item[1]); }
    else if (!line.trim()) { flushParagraph(); flushItems(); }
    else { flushItems(); paragraph.push(line.trim()); }
  }
  flushParagraph(); flushItems();
  return blocks;
}
