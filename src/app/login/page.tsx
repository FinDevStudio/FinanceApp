"use client";
import { FormEvent, useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { safeReturnPath } from "@/lib/core/return-to";
import { createClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "verify" | "forgot";
const remaining = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 1000));

function requestedPath() { return safeReturnPath(new URLSearchParams(location.search).get("next")); }
function callbackUrl(next: string) { const url = new URL("/auth/callback", location.origin); url.searchParams.set("next", next); return url.toString(); }

export default function Login() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [countdown, setCountdown] = useState({ resend: 0, expiry: 0 });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("mode") === "signup") setMode("signup");
    const challenge = params.get("challenge"), challengeEmail = params.get("email");
    if (challenge && challengeEmail) {
      setChallengeId(challenge); setEmail(challengeEmail); setMode("verify");
      setCooldownUntil(Date.now() + 60_000); setExpiresAt(Date.now() + 300_000);
      setMessage(`We sent a six-digit code to ${challengeEmail}.`);
    }
    if (params.get("error") === "verification") setMessage("That link could not be verified. Request a password reset link and try again.");
    try { createClient().auth.getUser().then(({ data }) => { if (data.user) location.replace(`/start?next=${encodeURIComponent(requestedPath())}`); }); } catch { /* Explained when an auth action is attempted. */ }
  }, []);

  useEffect(() => {
    if (mode !== "verify") return;
    const update = () => setCountdown({ resend: remaining(cooldownUntil), expiry: remaining(expiresAt) });
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [mode, cooldownUntil, expiresAt]);

  async function api(path: string, body: unknown) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Authentication is temporarily unavailable.");
    return result;
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setMessage(""); setBusy(true);
    try {
      if (mode === "forgot") {
        const origin = location.origin;
        const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=%2Freset-password` });
        if (error) throw error;
        setMessage("If an account exists for this email, a password reset link has been sent.");
        return;
      }
      if (mode === "signup" && password !== confirmPassword) throw new Error("The passwords do not match.");
      // Clear any legacy browser session so a login cannot appear authenticated before OTP.
      await createClient().auth.signOut();
      const result = await api("/api/auth/otp/start", { email, password, mode, next: requestedPath() });
      setChallengeId(result.challengeId); setCode(""); setCooldownUntil(Date.now() + result.resendAfter * 1000); setExpiresAt(Date.now() + result.expiresIn * 1000); setMode("verify");
      setMessage(`We sent a six-digit code to ${email}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication is temporarily unavailable.");
    } finally { setBusy(false); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setMessage("Enter the six-digit code from your email."); return; }
    setBusy(true); setMessage("");
    try {
      const result = await api("/api/auth/otp/verify", { challengeId, code });
      const { error } = await createClient().auth.setSession(result.session);
      if (error) throw error;
      location.assign(result.next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That code could not be verified.");
    } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true); setMessage("");
    try {
      const result = await api("/api/auth/otp/resend", { challengeId });
      setCode(""); setCooldownUntil(Date.now() + result.resendAfter * 1000); setExpiresAt(Date.now() + result.expiresIn * 1000); setMessage(`A new code was sent to ${email}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "We could not resend the code."); }
    finally { setBusy(false); }
  }

  async function signInWithGoogle() {
    setBusy(true); setMessage("");
    try {
      await createClient().auth.signOut();
      const { error } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl(requestedPath()) } });
      if (error) throw error;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in is temporarily unavailable."); setBusy(false);
    }
  }

  const title = mode === "signup" ? "Create your account" : mode === "verify" ? "Verify your email" : mode === "forgot" ? "Reset your password" : "Sign in";
  return (
    <PageShell title={title} intro="Your alerts, IPO reminders and followed funds in one place.">
      <section className="panel mx-auto max-w-md p-6">
        {mode === "verify" ? <>
          <p className="text-sm text-muted">Enter the six-digit code sent to <b>{email}</b>. The code expires in five minutes.</p>
          <form onSubmit={verify} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold">Email code
              <input autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required aria-label="Six-digit email code" value={code}
                onChange={event => { setCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setMessage(""); }}
                onPaste={event => { event.preventDefault(); setCode(event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6)); }}
                className="field mt-1.5 text-center font-mono text-2xl tracking-[0.5em]" />
            </label>
            <p aria-live="polite" className="text-xs text-muted">{countdown.expiry ? `Code expires in ${Math.floor(countdown.expiry / 60)}:${String(countdown.expiry % 60).padStart(2, "0")}.` : "This code has expired. Request a new one."}</p>
            <button disabled={busy || countdown.expiry === 0} className="btn-primary w-full">{busy ? "Please wait…" : "Verify and sign in"}</button>
          </form>
          <button type="button" onClick={resend} disabled={busy || countdown.resend > 0} className="mt-4 w-full text-sm font-semibold text-brand disabled:opacity-50">
            {countdown.resend > 0 ? `Resend code in ${countdown.resend}s` : "Resend code"}
          </button>
          <button type="button" onClick={() => { setMode("signin"); setMessage(""); setCode(""); }} className="mt-3 w-full text-sm text-muted underline">Back to sign in</button>
        </> : <>
          {mode === "signin" && <button type="button" onClick={signInWithGoogle} disabled={busy} className="btn w-full border border-line hover:border-brand">Continue with Google</button>}
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-semibold">Email<input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="field mt-1.5 font-normal" /></label>
            {mode !== "forgot" && <label className="block text-sm font-semibold">Password<input type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={event => setPassword(event.target.value)} className="field mt-1.5 font-normal" /></label>}
            {mode === "signup" && <label className="block text-sm font-semibold">Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="field mt-1.5 font-normal" /></label>}
            <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : mode === "forgot" ? "Send reset link" : mode === "signup" ? "Create account" : "Continue to email code"}</button>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm font-semibold text-brand">
            {mode === "signin" && <button type="button" onClick={() => { setMode("forgot"); setMessage(""); }}>Forgot password?</button>}
            {mode !== "signin" && <button type="button" onClick={() => { setMode("signin"); setMessage(""); }}>Back to sign in</button>}
            {mode !== "forgot" && <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMessage(""); }}>{mode === "signup" ? "I already have an account" : "Create an account"}</button>}
          </div>
        </>}
        {message && <p role="status" className="mt-4 rounded-xl bg-canvas p-3 text-sm">{message}</p>}
      </section>
    </PageShell>
  );
}
