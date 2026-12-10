"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { useUser } from "@/components/use-user";
import { indiaTime, money } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { SignInPrompt } from "@/components/sign-in-prompt";

type Rule = { id: string; asset: string; kind: string; target: number | null; percent: number | null; every_days: number | null; active: boolean; scheme: { scheme_code: number; scheme_name: string; plan_type: string | null; option_type: string | null } | null };
type Sent = { id: string; message: string; status: string; created_at: string };

const describe = (r: Rule) =>
  r.kind === "above" ? `When it rises to ${money(Number(r.target))}`
  : r.kind === "below" ? `When it falls to ${money(Number(r.target))}`
  : r.kind === "drop" ? `When it drops ${Number(r.percent)}%`
  : r.every_days === 1 ? "Every day" : r.every_days === 7 ? "Every week" : "Every month";

export default function Alerts() {
  const email = useUser();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [sent, setSent] = useState<Sent[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = createClient();
    const [a, b] = await Promise.all([
      db.from("alert_rules").select("id,asset,kind,target,percent,every_days,active,scheme:mutual_fund_schemes(scheme_code,scheme_name,plan_type,option_type)").order("created_at", { ascending: false }),
      db.from("alert_events").select("id,message,status,created_at").order("created_at", { ascending: false }).limit(20),
    ]);
    if (a.error) return setError("Alerts are not ready. Run the new database migration first.");
    setRules(a.data as unknown as Rule[]);
    setSent((b.data ?? []) as Sent[]);
  }, []);

  useEffect(() => { if (email) load(); }, [email, load]);

  async function change(action: "toggle" | "delete", rule: Rule) {
    const table = createClient().from("alert_rules");
    const { error } = action === "delete" ? await table.delete().eq("id", rule.id) : await table.update({ active: !rule.active }).eq("id", rule.id);
    if (error) setError("That did not save. Try again.");
    else load();
  }

  return (
    <PageShell title="Your alerts" intro="Everything we will email you about. Set new ones on any fund page or on the gold page.">
      {error && <p role="alert" className="panel mb-4 p-4 text-sm">{error}</p>}
      {email === null ? (
        <section className="panel max-w-md p-6"><p className="text-sm">Sign in to see your alerts.</p><div className="mt-4"><SignInPrompt returnTo="/alerts" label="Sign in or create account" description="Create a free account to manage personal price alerts and review your sent notifications." /></div></section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] lg:items-start">
          <section className="panel p-2">
            {rules === null ? <p className="p-6 text-sm text-muted">{error ? "No alerts to show." : "Loading…"}</p> : !rules.length ? (
              <div className="p-6"><p className="text-sm">You have no alerts yet.</p><div className="mt-4 flex flex-wrap gap-3"><Link href="/funds" className="btn-primary">Pick a fund</Link><Link href="/gold" className="btn border border-line">Watch gold</Link></div></div>
            ) : (
              <ul className="divide-y divide-line">
                {rules.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <Link href={r.scheme ? `/funds/${r.scheme.scheme_code}` : "/gold"} className="font-semibold hover:text-brand">
                        {r.scheme ? [r.scheme.scheme_name, r.scheme.plan_type, r.scheme.option_type].filter(Boolean).join(", ") : `${r.asset === "gold_24k" ? "24K" : "22K"} gold per gram`}
                      </Link>
                      <p className="text-sm text-muted">{describe(r)}{!r.active && " (paused)"}</p>
                    </div>
                    <div className="flex gap-4 text-sm font-semibold">
                      <button onClick={() => change("toggle", r)} className="text-brand">{r.active ? "Pause" : "Resume"}</button>
                      <button onClick={() => change("delete", r)} className="text-ember">Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel p-5">
            <h2 className="text-xl font-bold">Recently sent</h2>
            {!sent.length && <p className="mt-2 text-sm text-muted">Nothing has been sent yet.</p>}
            <ul className="mt-2 divide-y divide-line">
              {sent.map((s) => (
                <li key={s.id} className="py-3 text-sm"><p>{s.message}</p><p className="text-xs text-muted">{indiaTime(s.created_at)}{s.status === "failed" && ", could not be sent. We will try again."}</p></li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </PageShell>
  );
}
