import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";

export const OTP_TTL_SECONDS = 300;
export const OTP_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;

export function otpSecret() {
  const value = process.env.OTP_SECRET;
  if (!value || value.length < 32) throw new Error("OTP_SECRET must be set to at least 32 characters.");
  return value;
}

export function newOtp() { return String(randomInt(0, 1_000_000)).padStart(6, "0"); }
export function newChallengeId() { return randomUUID(); }
export function hashOtp(id: string, code: string) { return createHmac("sha256", otpSecret()).update(`${id}:${code}`).digest("hex"); }

export function sealSession(value: unknown) {
  const iv = randomBytes(12);
  const key = createHash("sha256").update(otpSecret()).digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { session_ciphertext: ciphertext.toString("base64url"), session_iv: iv.toString("base64url"), session_tag: cipher.getAuthTag().toString("base64url") };
}

export function openSession(ciphertext: string, iv: string, tag: string) {
  const key = createHash("sha256").update(otpSecret()).digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8")) as { access_token: string; refresh_token: string };
}
