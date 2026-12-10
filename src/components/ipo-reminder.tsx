"use client";
import { Bell, BellRing } from "lucide-react";
import { usePathname } from "next/navigation";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { useEffect, useState } from "react";
import type { ReminderKind } from "@/lib/core/reminders";
import { createClient } from "@/lib/supabase/client";

type Saved = Record<ReminderKind, boolean> & { id: string; ipo_id: string };
type All = { signedIn: boolean; ready: boolean; byIpo: Map<string, Saved> };

const OPTIONS: [ReminderKind, string][] = [["last_day", "On the last day, 9 am"], ["two_hours", "2 hours before it closes"], ["half_hour", "30 minutes before it closes"]];

// Every card on a page shares one read of the person's reminders.
let shared: Promise<All> | null = null;
function load(): Promise<All> {
  shared ??= (async () => {
    const db = createClient();
    const { data: auth } = await db.auth.getUser();
    if (!auth.user) return { signedIn: false, ready: true, byIpo: new Map() };
    const { data, error } = await db.from("ipo_reminders").select("id,ipo_id,last_day,two_hours,half_hour");
    return { signedIn: true, ready: !error, byIpo: new Map(((data ?? []) as Saved[]).map((r) => [r.ipo_id, r])) };
  })().catch(() => ({ signedIn: false, ready: false, byIpo: new Map() }));
  // Read again after a moment, so moving between pages shows fresh choices.
  setTimeout(() => { shared = null; }, 3_000);
  return shared;
}

export function IpoReminder({ ipoId }: { ipoId: string }) {
  const path = usePathname();
  const [state, setState] = useState<{ signedIn: boolean; ready: boolean; saved: Saved | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Record<ReminderKind, boolean>>({ last_day: true, two_hours: true, half_hour: true });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load().then((all) => {
      const saved = all.byIpo.get(ipoId) ?? null;
      setState({ signedIn: all.signedIn, ready: all.ready, saved });
      if (saved) setChoice({ last_day: saved.last_day, two_hours: saved.two_hours, half_hour: saved.half_hour });
    });
  }, [ipoId]);

  if (!state) return <span className="btn invisible">Remind me</span>;
  if (!state.signedIn) return <SignInPrompt returnTo={path} label="Sign in for reminders" description="Create a free account to save IPO closing reminders and receive personal notifications." className="btn border border-line"><><Bell size={16} /> Sign in for reminders</></SignInPrompt>;
  if (!state.ready) return <p className="text-xs text-muted">Reminders are not set up yet.</p>;

  async function save(turnOff: boolean) {
    setBusy(true); setMessage("");
    const table = createClient().from("ipo_reminders");
    const result = turnOff && state?.saved ? await table.delete().eq("id", state.saved.id).select()
      : state?.saved ? await table.update(choice).eq("id", state.saved.id).select("id,ipo_id,last_day,two_hours,half_hour")
      : await table.insert({ ipo_id: ipoId, ...choice }).select("id,ipo_id,last_day,two_hours,half_hour");
    setBusy(false);
    shared = null;
    if (result.error) return setMessage("That did not save. Try again.");
    setState((s) => s && { ...s, saved: turnOff ? null : (result.data[0] as Saved) });
    setOpen(false);
  }

  const none = !choice.last_day && !choice.two_hours && !choice.half_hour;

  return (
    <div className="w-full">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`btn w-full ${state.saved ? "bg-sun text-night" : "bg-ink text-canvas"}`}>
        {state.saved ? <><BellRing size={16} /> Reminders on</> : <><Bell size={16} /> Remind me</>}
      </button>
      {open && (
        <fieldset className="mt-2 rounded-2xl bg-canvas p-3 text-sm">
          <legend className="sr-only">When to email me</legend>
          {OPTIONS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 py-1">
              <input type="checkbox" checked={choice[key]} onChange={(e) => setChoice({ ...choice, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
          <div className="mt-2 flex gap-4 font-semibold">
            <button type="button" disabled={busy || none} onClick={() => save(false)} className="text-brand disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
            {state.saved && <button type="button" disabled={busy} onClick={() => save(true)} className="text-ember">Turn off</button>}
          </div>
        </fieldset>
      )}
      {message && <p role="status" className="mt-1 text-xs text-ember">{message}</p>}
    </div>
  );
}
