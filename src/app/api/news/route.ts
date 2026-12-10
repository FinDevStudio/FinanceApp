import { NextResponse, type NextRequest } from "next/server";
import { getNews } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const region = request.nextUrl.searchParams.get("region") === "world" ? "world" : "india";
  try {
    return NextResponse.json(await getNews(region), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "News is temporarily unavailable." }, { status: 502 });
  }
}
