import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { hashOtp, openSession } from "@/lib/auth/email-otp";
import { safeReturnPath } from "@/lib/core/return-to";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { challengeId, code } = await request.json() as { challengeId?: string; code?: string };
    if (!challengeId || !/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code ?? "")) return NextResponse.json({ error: "Enter the six-digit code from your email." }, { status: 400 });
    const { data, error } = await adminClient().rpc("consume_email_auth_otp", { p_id: challengeId, p_otp_hash: hashOtp(challengeId, code!), p_now: new Date().toISOString() });
    if (error) return NextResponse.json({ error: "Email verification is not ready." }, { status: 503 });
    const result = data?.[0];
    if (!result?.valid) return NextResponse.json({ error: result?.locked ? "Too many incorrect codes. Sign in again to request a new code." : "That code is invalid, expired or already used." }, { status: result?.locked ? 429 : 401 });
    const session = openSession(result.session_ciphertext, result.session_iv, result.session_tag);
    return NextResponse.json({ session, next: safeReturnPath(result.return_to) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Authentication is temporarily unavailable." }, { status: 503 }); }
}
