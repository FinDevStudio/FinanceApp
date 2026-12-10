"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, useState } from "react";
import type { AlertKind } from "@/lib/core/alerts";
import { money } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { useUser } from "./use-user";

type Props =
  | { schemeId: string; price: number | null; gold?: never }
  | { gold: { price_24k: number | null; price_22k: number | null }; schemeId?: never; price?: never };

const KINDS: [AlertKind, string][] = [
  ["below", "Price falls to a target"],
  ["above", "Price rises to a target"],
  ["drop", "Price drops by a percentage"],
  ["periodic", "Send me the price regularly"],
];

export function AlertForm(props: Props) {
  const path = usePathname();
  const email = useUser();
  const [karat, setKarat] = useState<"gold_24k" | "gold_22k">("gold_24k");
  const [kind, setKind] = useState<AlertKind>("below");
  const [amount, setAmount] = useState("");
  const [every, setEvery] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const now = props.gold ? props.gold[karat === "gold_24k" ? "price_24k" : "price_22k"] : props.price;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const value = Number(amount);
    const { error } = await createClient().from("alert_rules").insert({
      asset: props.gold ? karat : "fund",
      scheme_id: props.schemeId ?? null,
      kind,
      target: kind === "above" || kind === "below" ? value : null,
      percent: kind === "drop" ? value : null,
      every_days: kind === "periodic" ? Number(every) : null,
    });
    setBusy(false);
    if (error) setMessage(error.message.includes("up to 20") ? error.message : "Could not save the alert. Check that the new database setup has been run.");
    else { setAmount(""); setMessage("Alert saved. We will email you."); }
  }

  return (
    <section className="panel p-6" aria-labelledby="alert-title">
      <h2 id="alert-title" className="text-2xl font-bold">Email me</h2>
      {email === null ? (
        <>
          <p className="mt-2 text-sm text-muted">Sign in to set price alerts.</p>
          <div className="mt-4"><SignInPrompt returnTo={path} label="Sign in or create account" description="Create a free account to receive personalised fund and gold price alerts." /></div>
        </>
      ) : (
        <form onSubmit={save} className="mt-4 space-y-4">
          {props.gold && (
            <label className="block text-sm font-semibold">Gold
              <select value={karat} onChange={(e) => setKarat(e.target.value as typeof karat)} className="field mt-1.5 font-normal">
                <option value="gold_24k">24 karat</option>
                <option value="gold_22k">22 karat</option>
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold">When
            <select value={kind} onChange={(e) => { setKind(e.target.value as AlertKind); setAmount(""); }} className="field mt-1.5 font-normal">
              {KINDS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
          {kind === "periodic" ? (
            <label className="block text-sm font-semibold">How often
              <select value={every} onChange={(e) => setEvery(e.target.value)} className="field mt-1.5 font-normal">
                <option value="1">Every day</option>
                <option value="7">Every week</option>
                <option value="30">Every month</option>
              </select>
            </label>
          ) : (
            <label className="block text-sm font-semibold">{kind === "drop" ? "Drop of (%)" : props.gold ? "Target price per gram (₹)" : "Target NAV (₹)"}
              <input type="number" required value={amount} onChange={(e) => setAmount(e.target.value)} className="field mt-1.5 font-normal"
                min={kind === "drop" ? 0.1 : 0.01} max={kind === "drop" ? 99 : undefined} step="any" />
              {now != null && <span className="mt-1 block text-xs font-normal text-muted">Now {money(now)}. {kind === "drop" && "Measured from the highest price after you set this."}</span>}
            </label>
          )}
          <button disabled={busy || !email} className="btn-primary w-full">{busy ? "Saving…" : "Save alert"}</button>
          {email && <p className="text-xs text-muted">Sent to {email}. <Link href="/alerts" className="font-semibold text-brand">See your alerts</Link></p>}
        </form>
      )}
      {message && <p role="status" className="mt-4 rounded-xl bg-canvas p-3 text-sm">{message}</p>}
    </section>
  );
}
