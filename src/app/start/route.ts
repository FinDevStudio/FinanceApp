import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Where everyone lands after signing in: their own dashboard. */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  const path = !viewer ? "/login" : viewer.isAdmin ? "/admin" : "/dashboard";
  return NextResponse.redirect(new URL(path, request.url));
}
