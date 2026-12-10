"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/components/use-user";
import { SignInPrompt } from "@/components/sign-in-prompt";

export function WatchlistButton({ schemeId, schemeCode }: { schemeId: string; schemeCode: number }) {
  const email = useUser();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    if (!email) return;
    setBusy(true); setMessage("");
    try {
      const db = createClient();
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) throw new Error("Signed-out session");
      let { data: list, error } = await db.from("user_watchlists").select("id").eq("name", "My Watchlist").maybeSingle();
      if (error) throw error;
      if (!list) {
        const result = await db.from("user_watchlists").insert({ user_id: auth.user.id, name: "My Watchlist" }).select("id").single();
        if (result.error) throw result.error;
        list = result.data;
      }
      const result = await db.from("user_watchlist_schemes").insert({ watchlist_id: list.id, scheme_id: schemeId });
      if (result.error && result.error.code !== "23505") throw result.error;
      setSaved(true);
    } catch {
      setMessage("Could not save this fund. Check the account tables and try again.");
    } finally { setBusy(false); }
  }

  return <>
    {email === null ? <SignInPrompt returnTo={`/funds/${schemeCode}`} label="Save to watchlist" description="Create a free account to save this fund and other research to your personal watchlist." className="btn border border-line" />
      : <button type="button" disabled={email === undefined || busy || saved} onClick={save} className="btn border border-line disabled:opacity-60">{email === undefined ? "Checking account…" : saved ? "Saved to watchlist" : busy ? "Saving…" : "Save to watchlist"}</button>}
    {message && <p role="status" className="mt-2 text-sm text-ember">{message}</p>}
  </>;
}
