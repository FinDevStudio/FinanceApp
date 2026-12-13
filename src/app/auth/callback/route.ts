import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { safeReturnPath } from "@/lib/core/return-to";
import { createEmailOtpChallenge } from "@/lib/auth/email-otp";

export async function GET(request: NextRequest) {
  const url = new URL(request.url); const code = url.searchParams.get("code");
  if (code && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const next = safeReturnPath(url.searchParams.get("next"));
    const response = next === "/reset-password" ? NextResponse.redirect(new URL(next, url.origin)) : null;
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => request.cookies.getAll(), setAll: ((items) => { if (response) items.forEach(({ name, value, options }) => response.cookies.set(name, value, options)); }) as SetAllCookies } });
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user || !data.session) return NextResponse.redirect(new URL("/login?error=verification", url.origin));
    if (response) return response;
    try {
      const challenge = await createEmailOtpChallenge({ userId: data.user.id, email: data.user.email ?? "", session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token }, next });
      const verify = new URL("/login", url.origin);
      verify.searchParams.set("challenge", challenge.challengeId);
      verify.searchParams.set("email", data.user.email ?? "");
      return NextResponse.redirect(verify);
    } catch { return NextResponse.redirect(new URL("/login?error=verification", url.origin)); }
  }
  return NextResponse.redirect(new URL("/login", url.origin));
}
