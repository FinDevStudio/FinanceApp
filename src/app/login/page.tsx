"use client";
import { FormEvent, useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { safeReturnPath } from "@/lib/core/return-to";
import { createClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "verify" | "forgot";

function requestedPath() {
  return safeReturnPath(new URLSearchParams(location.search).get("next"));
}

function callbackUrl(next: string) {
  const url = new URL("/auth/callback", location.origin);
  url.searchParams.set("next", next);
  return url.toString();
}

export default function Login() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("mode") === "signup") setMode("signup");
    if (params.get("error") === "verification") setMessage("That email link could not be verified. Request a new code and try again.");
    try {
      createClient().auth.getUser().then(({ data }) => { if (data.user) location.replace(`/start?next=${encodeURIComponent(requestedPath())}`); });
    } catch { /* Shown when an auth action is attempted. */ }
  }, []);

  async function run(action: (db: ReturnType<typeof createClient>) => Promise<{ error: Error | null }>, done: string) {
    setBusy(true); setMessage("");
    try {
      const { error } = await action(createClient());
      if (error) throw error;
      setMessage(done);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Authentication is not available right now.");
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = requestedPath();
    if (mode === "signup" && password !== confirmPassword) return setMessage("The passwords do not match.");
    if (mode === "forgot") {
      return run(db => db.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl("/reset-password") }), "If an account exists for this email, a password reset link has been sent.");
    }
    if (mode === "signup") {
      return run(async db => {
        const result = await db.auth.signUp({ email, password, options: { emailRedirectTo: callbackUrl(next) } });
        if (!result.error && result.data.session) location.assign(next);
        if (!result.error) { setMode("verify"); setMessage("Enter the verification code sent to your email, or use the confirmation link in that message."); }
        return result;
      }, "Enter the verification code sent to your email, or use the confirmation link in that message.");
    }
    return run(async db => {
      const result = await db.auth.signInWithPassword({ email, password });
      if (!result.error) location.assign(next);
      return result;
    }, "");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    await run(async db => {
      const result = await db.auth.verifyOtp({ email, token: token.trim(), type: "signup" });
      if (!result.error) location.assign(requestedPath());
      return result;
    }, "");
  }

  async function resend() {
    await run(db => db.auth.resend({ type: "signup", email, options: { emailRedirectTo: callbackUrl(requestedPath()) } }), "A new verification message has been sent if the address is eligible.");
  }

  const title = mode === "signup" ? "Create your account" : mode === "verify" ? "Verify your email" : mode === "forgot" ? "Reset your password" : "Sign in";
  return (
    <PageShell title={title} intro="Your alerts, IPO reminders and followed funds in one place.">
      <section className="panel mx-auto max-w-md p-6">
        {mode === "verify" ? (
          <>
            <p className="text-sm text-muted">Enter the one-time code sent to <b>{email}</b>.</p>
            <form onSubmit={verify} className="mt-5 space-y-4">
              <label className="block text-sm font-semibold">Email code<input inputMode="numeric" autoComplete="one-time-code" required value={token} onChange={e => setToken(e.target.value)} className="field mt-1.5 font-normal" /></label>
              <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : "Verify email"}</button>
            </form>
            <button type="button" onClick={resend} disabled={busy} className="mt-4 w-full text-sm font-semibold text-brand">Resend verification email</button>
          </>
        ) : (
          <>
            {mode === "signin" && <button onClick={() => run(db => db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl(requestedPath()) } }), "Opening Google…")} disabled={busy} className="btn w-full border border-line hover:border-brand">Continue with Google</button>}
            <form onSubmit={submit} className={`${mode === "signin" ? "mt-5 border-t border-line pt-5" : ""} space-y-4`}>
              <label className="block text-sm font-semibold">Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="field mt-1.5 font-normal" /></label>
              {mode !== "forgot" && <label className="block text-sm font-semibold">Password<input type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} className="field mt-1.5 font-normal" /></label>}
              {mode === "signup" && <label className="block text-sm font-semibold">Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="field mt-1.5 font-normal" /></label>}
              <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : mode === "forgot" ? "Send reset link" : mode === "signup" ? "Create account" : "Sign in"}</button>
            </form>
            <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm font-semibold text-brand">
              {mode === "signin" && <button type="button" onClick={() => { setMode("forgot"); setMessage(""); }}>Forgot password?</button>}
              {mode !== "signin" && <button type="button" onClick={() => { setMode("signin"); setMessage(""); }}>Back to sign in</button>}
              {mode !== "forgot" && <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMessage(""); }}>{mode === "signup" ? "I already have an account" : "Create an account"}</button>}
            </div>
          </>
        )}
        {message && <p role="status" className="mt-4 rounded-xl bg-canvas p-3 text-sm">{message}</p>}
      </section>
    </PageShell>
  );
}
