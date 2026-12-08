import { isDue, SCHEDULE } from "@/lib/core/schedule";
import { adminClient } from "@/lib/supabase/admin";
import { runJob } from "./run";

type Name = keyof typeof SCHEDULE;
const store = globalThis as typeof globalThis & { fundscopeScheduler?: boolean };
const tried = new Map<Name, { at: number; failed: boolean }>();
const say = (text: string) => console.log(`[schedule] ${new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} ${text}`);

/** The last attempt, from the database (so restarts remember it) or from this run. */
async function lastAttempt(name: Name) {
  const { data, error } = await adminClient().from("data_ingestion_logs").select("started_at,status").eq("job_name", name).order("started_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const saved = data[0] ? { at: Date.parse(data[0].started_at), failed: data[0].status === "failed" } : null;
  const here = tried.get(name) ?? null;
  return here && (!saved || here.at > saved.at) ? here : saved;
}

async function tick() {
  for (const name of Object.keys(SCHEDULE) as Name[]) {
    if (name === "ipo" && !process.env.IPOALERTS_API_KEY) continue;
    // IPO requests are rationed, so a failed run waits for its next time.
    if (!isDue(SCHEDULE[name], Date.now(), await lastAttempt(name), name !== "ipo")) continue;
    const at = Date.now();
    try {
      const report = await runJob(name, false);
      tried.set(name, { at, failed: false });
      const alerts = report.alerts as { emails: number; failed: number } | undefined;
      say(`${name}: saved ${report.written}${alerts?.emails ? `, sent ${alerts.emails} alert email(s)` : ""}${alerts?.failed ? `, ${alerts.failed} email(s) failed` : ""}`);
    } catch (error) {
      tried.set(name, { at, failed: true });
      say(`${name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
}

/** Checks once a minute while the app is running. */
export function startScheduler() {
  if (store.fundscopeScheduler) return;
  store.fundscopeScheduler = true;
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (error) {
      say(`could not check the schedule: ${error instanceof Error ? error.message : "unknown error"}`);
    } finally {
      busy = false;
    }
  };
  say("on. Jobs run while this app is running.");
  setTimeout(run, 5_000);
  setInterval(run, 60_000);
}
