import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { safeReturnPath } from "@/lib/core/return-to";

export const dynamic = "force-dynamic";

/** Where everyone lands after signing in: their own dashboard. */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  const requested = safeReturnPath(request.nextUrl.searchParams.get("next"));
  const path = !viewer ? "/login" : requested !== "/start" ? requested : viewer.isAdmin ? "/admin" : "/dashboard";
  return NextResponse.redirect(new URL(path, request.url));
}
