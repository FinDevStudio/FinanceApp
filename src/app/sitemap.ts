import type { MetadataRoute } from "next";
import { getLearnIndex } from "@/lib/learn";
import { getCreditCards } from "@/lib/credit-cards/data";
import { CREDIT_CARD_GUIDES } from "@/lib/credit-cards/guides";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const [{ articles }, creditCards] = await Promise.all([getLearnIndex(), getCreditCards()]);
  const paths = ["/", "/funds", "/stocks", "/etfs", "/credit-cards", "/credit-cards/compare", "/credit-cards/finder", "/credit-cards/calculator", "/credit-cards/alternatives", "/credit-cards/learn", "/overlap", "/gold", "/gold-funds", "/ipo", "/news", "/learn"];
  return [
    ...paths.map(path => ({ url: `${origin}${path}`, changeFrequency: path === "/" ? "daily" as const : "weekly" as const, priority: path === "/" ? 1 : 0.7 })),
    ...creditCards.cards.map(card => ({ url: `${origin}/credit-cards/${card.card_key}`, lastModified: card.last_verified_at ?? card.source_fetched_at ?? undefined, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...CREDIT_CARD_GUIDES.map(guide => ({ url: `${origin}/credit-cards/learn/${guide.slug}`, lastModified: guide.reviewed, changeFrequency: "yearly" as const, priority: 0.5 })),
    ...articles.map(article => ({ url: `${origin}/learn/${article.slug}`, lastModified: article.last_reviewed_at ?? article.published_at ?? undefined, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
