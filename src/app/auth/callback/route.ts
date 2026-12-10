import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { safeReturnPath } from "@/lib/core/return-to";

export async function GET(request: NextRequest) {
  const url = new URL(request.url); const code = url.searchParams.get("code");
  if (code && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const next = safeReturnPath(url.searchParams.get("next"));
    const response = NextResponse.redirect(new URL(next, url.origin));
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => request.cookies.getAll(), setAll: ((items) => items.forEach(({ name, value, options }) => response.cookies.set(name, value, options))) as SetAllCookies } });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return response;
    const failure = new URL("/login", url.origin);
    failure.searchParams.set("error", "verification");
    return NextResponse.redirect(failure);
  }
  return NextResponse.redirect(new URL("/login", url.origin));
}
