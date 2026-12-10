import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const statuses = new Set(["draft", "review", "published", "archived"]);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reply = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  if (!(await getViewer())?.isAdmin) return reply("Only an admin can manage learning articles.", 403);
  const db = adminClient();
  const [articles, categories] = await Promise.all([
    db.from("learn_articles").select("*,category:learn_categories(id,slug,name)").order("updated_at", { ascending: false }),
    db.from("learn_categories").select("id,slug,name,description,sort_order").order("sort_order"),
  ]);
  if (articles.error || categories.error) return reply("Learning content is not set up. Apply the learning-centre migration first.", 503);
  return NextResponse.json({ articles: articles.data ?? [], categories: categories.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return reply("Only an admin can manage learning articles.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return reply("Send an article to save.");
  const text = (key: string, max: number) => String(body[key] ?? "").trim().slice(0, max);
  const slug = text("slug", 120), title = text("title", 180), excerpt = text("excerpt", 400);
  const categoryId = text("category_id", 80), content = text("content_markdown", 100_000);
  const status = text("status", 20), seoTitle = text("seo_title", 180), metaDescription = text("meta_description", 320);
  const videoSearchQuery = text("video_search_query", 180);
  const reviewed = text("last_reviewed_at", 10) || null;
  if (!slugPattern.test(slug)) return reply("Use a lowercase URL slug with letters, numbers and hyphens.");
  if (!title || !excerpt || !content) return reply("Title, summary and article body are required.");
  if (!statuses.has(status)) return reply("Choose a valid article status.");
  if (reviewed && !/^\d{4}-\d{2}-\d{2}$/.test(reviewed)) return reply("The review date must use YYYY-MM-DD.");
  const tags = Array.isArray(body.tags) ? body.tags.map(v => String(v).trim().slice(0, 40)).filter(Boolean).slice(0, 20) : [];
  const sources = Array.isArray(body.source_references) ? body.source_references.slice(0, 30).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const item = value as Record<string, unknown>, name = String(item.title ?? "").trim().slice(0, 180), url = String(item.url ?? "").trim().slice(0, 1000);
    if (!name || !(url.startsWith("https://") || (/^\/(?!\/)/.test(url) && !url.includes("\\")))) return [];
    return [{ title: name, url }];
  }) : [];
  const featuredImage = text("featured_image", 1000);
  if (featuredImage && !featuredImage.startsWith("https://")) return reply("Featured images must use an HTTPS URL.");
  if (status === "published" && (!reviewed || !sources.length)) return reply("Published articles need a review date and at least one source reference.");

  const db = adminClient();
  const { data: category, error: categoryError } = await db.from("learn_categories").select("id").eq("id", categoryId).maybeSingle();
  if (categoryError || !category) return reply("Choose an existing article category.");
  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    slug, title, excerpt, category_id: category.id, tags, status, content_markdown: content,
    seo_title: seoTitle || null, meta_description: metaDescription || null, video_search_query: videoSearchQuery || null,
    featured_image: featuredImage || null, source_references: sources,
    related_articles: Array.isArray(body.related_articles) ? body.related_articles.map(v => String(v).trim()).filter(v => slugPattern.test(v)).slice(0, 30) : [],
    related_scheme_codes: Array.isArray(body.related_scheme_codes) ? body.related_scheme_codes.map(Number).filter(v => Number.isSafeInteger(v) && v > 0).slice(0, 100) : [],
    related_symbols: Array.isArray(body.related_symbols) ? body.related_symbols.map(v => String(v).trim().toUpperCase()).filter(v => /^[A-Z0-9.-]{1,20}$/.test(v)).slice(0, 100) : [],
    last_reviewed_at: reviewed, updated_at: now,
  };
  const id = text("id", 80);
  const old = id ? await db.from("learn_articles").select("id,published_at").eq("id", id).maybeSingle() : null;
  if (old?.error) return reply("Could not read the existing article.", 500);
  if (id && !old?.data) return reply("That article was not found.", 404);
  if (id) row.author_id = undefined;
  else row.author_id = viewer.id;
  if (status === "published") row.published_at = old?.data?.published_at ?? now;
  const result = id
    ? await db.from("learn_articles").update(row).eq("id", id).select("id,slug,status").maybeSingle()
    : await db.from("learn_articles").insert(row).select("id,slug,status").single();
  if (result.error || !result.data) return reply(result.error?.code === "23505" ? "That article slug is already in use." : "Could not save the article.", 500);
  return NextResponse.json({ article: result.data });
}
