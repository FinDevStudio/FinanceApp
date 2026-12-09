import { NextRequest, NextResponse } from "next/server";
import { getFiveYears } from "../funds";

export async function GET(request: NextRequest) {
  const history = await getFiveYears(request.nextUrl.searchParams.get("code") ?? "");
  return history ? NextResponse.json(history) : NextResponse.json({ error: "Price history is unavailable." }, { status: 404 });
}
