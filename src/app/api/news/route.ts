import { NextResponse } from "next/server";
import { getFinancialNews } from "@/lib/news";

export const revalidate = 0;

export async function GET() {
  try {
    const feed = await getFinancialNews();
    return NextResponse.json(feed, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    const missingKey = !process.env.GNEWS_API_KEY?.trim();
    return NextResponse.json({ error: missingKey ? "News feed is not configured." : "News feed is temporarily unavailable." }, { status: missingKey ? 503 : 502 });
  }
}
