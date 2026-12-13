import nodemailer from "nodemailer";
import { adminClient } from "@/lib/supabase/admin";
import { safeReturnPath } from "@/lib/core/return-to";
import { newChallengeId, newOtp, otpSecret, OTP_COOLDOWN_SECONDS, OTP_TTL_SECONDS, sealSession, hashOtp } from "./email-otp-crypto";
export { hashOtp, newChallengeId, newOtp, openSession, otpSecret, OTP_COOLDOWN_SECONDS, OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS, sealSession } from "./email-otp-crypto";

export function assertOtpDeliveryConfigured() {
  otpSecret();
  const port = Number(process.env.SMTP_PORT);
  if (!process.env.SMTP_HOST || !Number.isInteger(port) || port <= 0 || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD || !process.env.SMTP_FROM_EMAIL) {
    throw new Error("Email delivery is not configured. Set the SMTP variables.");
  }
}

export async function createEmailOtpChallenge(input: { userId: string; email: string; session: { access_token: string; refresh_token: string }; next: string }) {
  assertOtpDeliveryConfigured();
  const admin = adminClient();
  const now = new Date();
  const claimed = await admin.rpc("claim_email_auth_send", { p_user_id: input.userId, p_now: now.toISOString() });
  if (claimed.error) throw new Error("Email verification is not ready. Apply the email OTP migration.");
  if (!claimed.data) throw new Error("Please wait 60 seconds before requesting another code.");
  const id = newChallengeId();
  const code = newOtp();
  const { error } = await admin.from("email_auth_challenges").insert({
    id, user_id: input.userId, email: input.email, return_to: safeReturnPath(input.next), otp_hash: hashOtp(id, code), ...sealSession(input.session),
    expires_at: new Date(now.getTime() + OTP_TTL_SECONDS * 1000).toISOString(), sent_at: now.toISOString(),
  });
  if (error) throw new Error("Could not start verification.");
  try { await sendLoginOtp(input.email, code); }
  catch {
    await admin.from("email_auth_challenges").delete().eq("id", id);
    throw new Error("We could not send the email code. Check the email configuration and try again in 60 seconds.");
  }
  return { challengeId: id, expiresIn: OTP_TTL_SECONDS, resendAfter: OTP_COOLDOWN_SECONDS };
}

export async function sendLoginOtp(to: string, code: string) {
  assertOtpDeliveryConfigured();
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM_EMAIL;
  if (!host || !Number.isInteger(port) || port <= 0 || !user || !pass || !from) throw new Error("Email delivery is not configured. Set the SMTP variables.");
  const transport = nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465 && host !== "127.0.0.1", auth: { user, pass }, connectionTimeout: 15_000, socketTimeout: 20_000 });
  try {
    await transport.sendMail({
      from: { name: process.env.ALERT_FROM_NAME || "Fundscope", address: from },
      to,
      subject: "Your Fundscope sign-in code",
      text: `Your six-digit sign-in code is ${code}. It expires in 5 minutes and can only be used once. If you did not request it, you can ignore this email.`,
      html: `<p>Your Fundscope sign-in code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">${code}</p><p>It expires in 5 minutes and can only be used once.</p><p>If you did not request it, you can ignore this email.</p>`,
    });
  } finally { transport.close(); }
}
