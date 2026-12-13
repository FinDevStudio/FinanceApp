import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { safeReturnPath } from "@/lib/core/return-to";
import { adminClient } from "@/lib/supabase/admin";
import { assertOtpDeliveryConfigured, createEmailOtpChallenge } from "@/lib/auth/email-otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responseError(message: string, status: number) { return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } }); }

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { email?: string; password?: string; mode?: string; next?: string };
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? "";
    if (!email || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8 || password.length > 1024 || !["signup", "signin"].includes(body.mode ?? "")) return responseError("Enter a valid email and password.", 400);

    try { assertOtpDeliveryConfigured(); }
    catch { return responseError("Email verification is not configured. Contact the site administrator.", 503); }
    if (!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return responseError("Authentication is not configured.", 503);

    const admin = adminClient();
    if (body.mode === "signup") {
      const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) {
        if (/already|registered|exists/i.test(error.message)) return responseError("An account already exists for this email. Sign in instead.", 409);
        return responseError("We could not create this account. Check the details and try again.", 400);
      }
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return responseError("Authentication is not configured.", 503);
    const auth = createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) return responseError("Email or password is incorrect.", 401);

    let challenge;
    try { challenge = await createEmailOtpChallenge({ userId: data.user.id, email, session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token }, next: safeReturnPath(body.next) }); }
    catch (error) {
      const message = error instanceof Error ? error.message : "Could not start email verification.";
      return responseError(message, message.startsWith("Please wait") ? 429 : 503);
    }
    return NextResponse.json(challenge, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return responseError("Authentication is temporarily unavailable.", 503);
  }
}
