"use client";
import { FormEvent, useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { createClient } from "@/lib/supabase/client";

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Someone already signed in goes straight to their dashboard.
  useEffect(() => {
    try {
      createClient().auth.getUser().then(({ data }) => { if (data.user) location.replace("/start"); });
    } catch { /* Shown when a button is pressed. */ }
  }, []);

  async function run(action: (db: ReturnType<typeof createClient>) => Promise<{ error: Error | null }>, done: string) {
    setBusy(true); setMessage("");
    try {
      const { error } = await action(createClient());
      if (error) throw error;
      setMessage(done);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Sign-in is not set up.");
    } finally { setBusy(false); }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async (db) => {
      const result = mode === "signin" ? await db.auth.signInWithPassword({ email, password }) : await db.auth.signUp({ email, password });
      // A full page load, so the server sees the new sign-in.
      if (!result.error && result.data.session) location.assign("/start");
      return result;
    }, mode === "signin" ? "Signed in. Opening your dashboard…" : "Check your email to confirm your account, then sign in.");
  };

  return (
    <PageShell title={mode === "signin" ? "Sign in" : "Create your account"} intro="Your alerts, IPO reminders and followed funds in one place.">
      <section className="panel mx-auto max-w-md p-6">
            <button onClick={() => run((db) => db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback` } }), "Opening Google…")}
              disabled={busy} className="btn w-full border border-line hover:border-brand">Continue with Google</button>
            <form onSubmit={submit} className="mt-5 space-y-4 border-t border-line pt-5">
              <label className="block text-sm font-semibold">Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-1.5 font-normal" /></label>
              <label className="block text-sm font-semibold">Password<input type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-1.5 font-normal" /></label>
              <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
            </form>
            <button onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(""); }} className="mt-4 w-full text-sm font-semibold text-brand">
              {mode === "signin" ? "Create an account instead" : "I already have an account"}
            </button>
        {message && <p role="status" className="mt-4 rounded-xl bg-canvas p-3 text-sm">{message}</p>}
      </section>
    </PageShell>
  );
}
