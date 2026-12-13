import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { hashOtp, newOtp, openSession, OTP_COOLDOWN_SECONDS, OTP_TTL_SECONDS, sealSession, sendLoginOtp } from "@/lib/auth/email-otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { challengeId } = await request.json() as { challengeId?: string };
    if (!challengeId || !/^[0-9a-f-]{36}$/i.test(challengeId)) return NextResponse.json({ error: "Verification session is invalid." }, { status: 400 });
    const admin = adminClient();
    const { data: challenge } = await admin.from("email_auth_challenges").select("id,user_id,email,attempts,used_at,expires_at").eq("id", challengeId).maybeSingle();
    if (!challenge || challenge.used_at || challenge.attempts >= 5) return NextResponse.json({ error: "This verification code can no longer be used. Sign in again." }, { status: 410 });
    const claimed = await admin.rpc("claim_email_auth_send", { p_user_id: challenge.user_id, p_now: new Date().toISOString() });
    if (claimed.error) return NextResponse.json({ error: "Email verification is not ready." }, { status: 503 });
    if (!claimed.data) return NextResponse.json({ error: "Please wait before requesting another code." }, { status: 429 });
    const code = newOtp();
    const { data: prior, error: readError } = await admin.from("email_auth_challenges").select("session_ciphertext,session_iv,session_tag").eq("id", challengeId).single();
    if (readError || !prior) return NextResponse.json({ error: "Verification session is unavailable." }, { status: 410 });
    const preservedSession = openSession(prior.session_ciphertext, prior.session_iv, prior.session_tag);
    const { data: updated, error } = await admin.from("email_auth_challenges").update({ otp_hash: hashOtp(challengeId, code), ...sealSession(preservedSession), expires_at: new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString(), sent_at: new Date().toISOString() }).eq("id", challengeId).is("used_at", null).lt("attempts", 5).select("id");
    if (error || !updated?.length) return NextResponse.json({ error: "Could not resend the code." }, { status: 410 });
    try { await sendLoginOtp(challenge.email, code); }
    catch { return NextResponse.json({ error: "We could not send the email code. Try again after the cooldown." }, { status: 503 }); }
    return NextResponse.json({ expiresIn: OTP_TTL_SECONDS, resendAfter: OTP_COOLDOWN_SECONDS }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Authentication is temporarily unavailable." }, { status: 503 }); }
}
