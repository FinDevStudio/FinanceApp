"use client";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { createClient } from "@/lib/supabase/client";

export default function ResetPassword() {
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { createClient().auth.getUser().then(({ data }) => setReady(Boolean(data.user))).catch(() => setReady(false)); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) return setMessage("The passwords do not match.");
    setBusy(true); setMessage("");
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) setMessage(error.message);
    else { await createClient().auth.signOut(); setMessage("Your password has been updated. Sign in with the new password."); }
  }

  return <PageShell title="Choose a new password" intro="Set a new password for your account.">
    <section className="panel mx-auto max-w-md p-6">
      {ready ? <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} className="field mt-1.5 font-normal" /></label>
        <label className="block text-sm font-semibold">Confirm new password<input type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} className="field mt-1.5 font-normal" /></label>
        <button disabled={busy} className="btn-primary w-full">{busy ? "Saving…" : "Update password"}</button>
      </form> : <p className="text-sm text-muted">{ready === null ? "Checking your reset link…" : "This reset link is missing or expired. Request another from the sign-in page."}</p>}
      {message && <p role="status" className="mt-4 rounded-xl bg-canvas p-3 text-sm">{message}</p>}
      {message.includes("updated") && <Link href="/login" className="btn-primary mt-4">Sign in</Link>}
    </section>
  </PageShell>;
}
