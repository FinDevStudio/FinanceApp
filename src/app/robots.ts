import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const origin = (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: ["/", "/learn/", "/funds/", "/etfs/", "/credit-cards/", "/ipo/", "/overlap/", "/news/", "/gold/"], disallow: ["/admin", "/dashboard", "/alerts", "/api", "/login", "/reset-password", "/portfolio", "/overlap/my-portfolio"] }],
    sitemap: `${origin}/sitemap.xml`,
  };
}
