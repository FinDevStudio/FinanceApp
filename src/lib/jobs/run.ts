import { isGoldScheme, parseNavAll } from "@/lib/core/amfi";
import { DEFAULT_IMPORT_DUTY_PERCENT, goldPerGram } from "@/lib/core/gold";
import { fromApi, type IpoRow } from "@/lib/core/ipo";
import { adminClient } from "@/lib/supabase/admin";
import { runAlerts } from "./alerts";
import { emailReady, sendAlertEmail } from "./email";
import { AMFI_URL, fetchGoldSpot, fetchHistory, fetchIpoPage, fetchNavFile } from "./sources";

type Report = Record<string, unknown> & { seen: number; written: number };

/** Daily prices for every fund, then fund alerts. */
async function nav(dry: boolean): Promise<Report> {
  const rows = parseNavAll(await fetchNavFile());
  // A short or broken file must not overwrite good data.
  if (rows.length < 5000) throw new Error(`AMFI file had only ${rows.length} prices, so nothing was saved`);
  const newest = rows.reduce((max, r) => (r.nav_date > max ? r.nav_date : max), "");
  const info = { newest, goldFunds: rows.filter((r) => isGoldScheme(r.scheme_name)).length, fundHouses: new Set(rows.map((r) => r.amc_name)).size };
  if (dry) return { seen: rows.length, written: 0, ...info };

  const db = adminClient();
  let written = 0, history = 0;
  for (let i = 0; i < rows.length; i += 4000) {
    const { data, error } = await db.rpc("apply_nav_rows", { p_rows: rows.slice(i, i + 4000) });
    if (error) throw error;
    written += data.schemes;
    history += data.history;
  }
  return { seen: rows.length, written, history, ...info, alerts: await runAlerts(db, "fund") };
}

/** One gold reading, then gold alerts. */
async function gold(dry: boolean): Promise<Report> {
  const { spot, updatedAt } = await fetchGoldSpot();
  const duty = Number(process.env.GOLD_IMPORT_DUTY_PERCENT || DEFAULT_IMPORT_DUTY_PERCENT);
  const prices = goldPerGram(spot, duty);
  const reading = { source_updated_at: updatedAt, spot_inr_per_ounce: spot, duty_percent: duty, ...prices };
  if (dry) return { seen: 1, written: 0, ...reading };

  const db = adminClient();
  const { error } = await db.from("gold_rates").upsert(reading, { onConflict: "source_updated_at" });
  if (error) throw error;
  return { seen: 1, written: 1, ...prices, alerts: await runAlerts(db, "gold") };
}

/**
 * Open and upcoming IPOs. The free plan allows 25 requests a day, 6 a minute, one IPO each,
 * so each of the four daily runs makes at most 6 requests and takes the later pages in turn.
 */
async function ipo(dry: boolean): Promise<Report> {
  const key = process.env.IPOALERTS_API_KEY;
  if (!key) return { seen: 0, written: 0, skipped: "IPOALERTS_API_KEY is not set" };
  let budget = 6;
  const found: IpoRow[] = [];
  const problems: string[] = [];

  const read = async (status: "open" | "upcoming", page: number) => {
    if (budget <= 0) return 0;
    budget--;
    try {
      const body = await fetchIpoPage(status, page, key);
      for (const item of body.ipos ?? []) {
        const row = fromApi(item);
        if (row) found.push(row);
      }
      return body.meta?.totalPages ?? 1;
    } catch (error) {
      problems.push(`${status} page ${page}: ${error instanceof Error ? error.message : "failed"}`);
      return 0;
    }
  };

  const openPages = await read("open", 1);
  const rest = Array.from({ length: Math.max(0, openPages - 1) }, (_, i) => i + 2);
  const turn = rest.length ? Math.floor(Date.now() / 9_000_000) * 5 % rest.length : 0;
  // Keep one request back for upcoming issues.
  for (const page of [...rest.slice(turn), ...rest.slice(0, turn)]) {
    if (budget <= 1) break;
    await read("open", page);
  }
  await read("upcoming", 1);

  if (!found.length && problems.length) throw new Error(problems.join("; "));
  if (!dry) {
    const db = adminClient();
    // One at a time: rows differ in which figures they carry. Typed-in QIB, NII, retail and rumoured figures are left alone.
    for (const row of found) {
      const { error } = await db.from("ipos").upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "external_id" });
      if (error) throw error;
    }
  }
  return { seen: found.length, written: dry ? 0 : found.length, problems, names: found.map((r) => r.name) };
}

/** Loads past prices for funds that have just started being tracked. */
async function backfill(dry: boolean): Promise<Report> {
  const db = adminClient();
  const { data: waiting, error } = await db.from("mutual_fund_schemes").select("id,scheme_code")
    .eq("track_history", true).is("history_filled_at", null).order("scheme_code").limit(8);
  if (error) throw error;
  let written = 0;
  const problems: string[] = [];
  for (const scheme of dry ? [] : waiting) {
    try {
      const points = await fetchHistory(Number(scheme.scheme_code));
      for (let i = 0; i < points.length; i += 1000) {
        const batch = points.slice(i, i + 1000).map((p) => ({ scheme_id: scheme.id, nav_date: p.date, nav: p.nav, source_url: "https://api.mfapi.in" }));
        // Prices already saved from AMFI win over the copy from mfapi.in.
        const saved = await db.from("scheme_nav_history").upsert(batch, { onConflict: "scheme_id,nav_date", ignoreDuplicates: true });
        if (saved.error) throw saved.error;
        written += batch.length;
      }
      await db.from("mutual_fund_schemes").update({ history_filled_at: new Date().toISOString() }).eq("id", scheme.id);
      await new Promise((done) => setTimeout(done, 500));
    } catch (problem) {
      problems.push(`${scheme.scheme_code}: ${problem instanceof Error ? problem.message : "failed"}`);
    }
  }
  return { seen: waiting.length, written, problems };
}

/** Sends one test message to your own address, to check the email settings. */
async function email(dry: boolean): Promise<Report> {
  if (!emailReady()) throw new Error("Email is not set up: add SMTP_USER and SMTP_PASSWORD to .env, then restart the app");
  if (dry) return { seen: 0, written: 0, ready: true };
  await sendAlertEmail(process.env.SMTP_USER!, ["Test message: your Fundscope email alerts are working"]);
  return { seen: 1, written: 1, sentTo: process.env.SMTP_USER };
}

export const JOBS = { nav, gold, ipo, backfill, email } as const;
export type JobName = keyof typeof JOBS;

/** Runs a job and records the result. A dry run only reads from the source and saves nothing. */
export async function runJob(name: JobName, dry: boolean): Promise<Report> {
  if (dry) return JOBS[name](true);
  const db = adminClient();
  const source = { nav: AMFI_URL, gold: "gold-api.com", ipo: "ipoalerts.in", backfill: "mfapi.in", email: "smtp" }[name];
  const log = await db.from("data_ingestion_logs").insert({ source, job_name: name, status: "running" }).select("id").single();
  const finish = (fields: object) => log.data && db.from("data_ingestion_logs").update({ ...fields, completed_at: new Date().toISOString() }).eq("id", log.data.id);
  try {
    const report = await JOBS[name](false);
    await finish({ status: "succeeded", records_seen: report.seen, records_written: report.written });
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : (error as { message?: string })?.message ?? "Job failed";
    await finish({ status: "failed", error_message: message.slice(0, 500) });
    throw new Error(message);
  }
}
