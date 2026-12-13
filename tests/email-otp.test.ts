import assert from "node:assert/strict";
import { test } from "node:test";
import { hashOtp, newChallengeId, newOtp, openSession, sealSession } from "../src/lib/auth/email-otp-crypto.ts";

process.env.OTP_SECRET = "test-only-otp-secret-that-is-at-least-32-characters-long";

test("OTP values are six numeric digits, including possible leading zeroes", () => {
  for (let i = 0; i < 100; i++) assert.match(newOtp(), /^\d{6}$/);
});

test("OTP hashes are bound to the challenge and code", () => {
  const id = newChallengeId();
  const hash = hashOtp(id, "012345");
  assert.equal(hashOtp(id, "012345"), hash);
  assert.notEqual(hashOtp(id, "112345"), hash);
  assert.notEqual(hashOtp(newChallengeId(), "012345"), hash);
});

test("Supabase sessions are encrypted at rest and can be recovered after verification", () => {
  const session = { access_token: "access-example", refresh_token: "refresh-example" };
  const sealed = sealSession(session);
  assert.notEqual(sealed.session_ciphertext, Buffer.from(JSON.stringify(session)).toString("base64url"));
  assert.deepEqual(openSession(sealed.session_ciphertext, sealed.session_iv, sealed.session_tag), session);
  assert.throws(() => openSession(sealed.session_ciphertext, sealed.session_iv, "AAAAAAAAAAAAAAAA"));
});
