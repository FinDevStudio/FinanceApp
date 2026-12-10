import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAdminUser } from "@/lib/core/roles";
import { emailReady } from "@/lib/jobs/email";
import { adminClient } from "@/lib/supabase/admin";

export const ADMIN_JOBS = [
  ["nav", "Mutual fund prices", "10:30 am and 11:30 pm"],
  ["backfill", "Fund price history", "Every 30 minutes"],
  ["gold", "Gold price", "5 times a day"],
  ["gold_history", "Gold past year", "1 am"],
  ["ipo", "IPO dates and subscriptions", "4 times a day"],
  ["ipo_gmp", "Grey market rumours", "9 times a day"],
  ["news", "News headlines", "Hourly"],
  ["credit_cards", "Credit card facts, rewards and lounge access", "Daily; CardAdvisor open dataset"],
  ["reminders", "IPO reminder emails", "Every minute, recorded when sent"],
] as const;

export type Run = { job_name: string; status: string; started_at: string; completed_at: string | null; records_written: number; error_message: string | null };

export type AdminData = {
  jobs: { name: string; label: string; when: string; last: Run | null; lastSuccess: string | null }[];
  freshness: { label: string; value: string | null; kind: "day" | "time" }[];
  counts: { label: string; value: number | string }[];
  admins: { id: string; email: string; me: boolean }[];
  recent: Run[];
  warnings: string[];
};

const RUN = "job_name,status,started_at,completed_at,records_written,error_message";

async function newest(db: SupabaseClient, table: string, column: string): Promise<string | null> {
  const { data } = await db.from(table).select(column).not(column, "is", null).order(column, { ascending: false }).limit(1);
  return (data?.[0] as unknown as Record<string, string> | undefined)?.[column] ?? null;
}

export async function allUsers(db: SupabaseClient): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 200) return users;
  }
}

export async function getAdminData(myId: string): Promise<AdminData> {
  const db = adminClient();
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const count = async (table: string, filter?: [string, string | boolean], since?: boolean) => {
    let query = db.from(table).select("*", { count: "exact", head: true });
    if (filter) query = query.eq(filter[0], filter[1]);
    if (since) query = query.gte("created_at", week);
    const { count, error } = await query;
    return error ? "–" : count ?? 0;
  };

  const [jobs, nav, gold, ipo, gmp, rumour, news, users, alerts, sent, failed, reminders, recent, reminderTable] = await Promise.all([
    Promise.all(ADMIN_JOBS.map(async ([name, label, when]) => {
      const [last, ok] = await Promise.all([
        db.from("data_ingestion_logs").select(RUN).eq("job_name", name).order("started_at", { ascending: false }).limit(1),
        db.from("data_ingestion_logs").select("started_at").eq("job_name", name).eq("status", "succeeded").order("started_at", { ascending: false }).limit(1),
      ]);
      return { name, label, when, last: (last.data?.[0] as Run | undefined) ?? null, lastSuccess: ok.data?.[0]?.started_at ?? null };
    })),
    newest(db, "mutual_fund_schemes", "nav_date"),
    newest(db, "gold_rates", "captured_at"),
    newest(db, "ipos", "latest_source_at"),
    newest(db, "ipos", "gmp_updated_at"),
    newest(db, "ipos", "rumoured_updated_at"),
    newest(db, "news_articles", "fetched_at"),
    allUsers(db),
    count("alert_rules", ["active", true]),
    count("alert_events", ["status", "sent"], true),
    count("alert_events", ["status", "failed"], true),
    count("ipo_reminders"),
    db.from("data_ingestion_logs").select(RUN).order("started_at", { ascending: false }).limit(15),
    db.from("ipo_reminders").select("id").limit(1),
  ]);

  const warnings = [
    reminderTable.error && "IPO reminders and saved news need their database tables. Run supabase/migrations/202612100001_reminders_news.sql in the Supabase SQL editor.",
    !emailReady() && "Email is not set up, so no alerts or reminders can be sent.",
    process.env.LOCAL_SCHEDULER !== "on" && "The built-in scheduler is off. Updates only run if supabase/schedule.sql is set up.",
    !process.env.IPO_GMP_API_KEY && !process.env.IPO_GMP_API_URL && "No grey market source is connected. Rumoured premiums only appear if you type them in.",
  ].filter((w): w is string => Boolean(w));

  return {
    jobs,
    freshness: [
      { label: "Newest fund price", value: nav, kind: "day" },
      { label: "Newest gold price", value: gold, kind: "time" },
      { label: "IPO data checked", value: ipo, kind: "time" },
      { label: "Newest rumour", value: [gmp, rumour].filter(Boolean).sort().pop() ?? null, kind: "time" },
      { label: "News saved", value: news, kind: "time" },
    ],
    counts: [
      { label: "Accounts", value: users.length },
      { label: "Price alerts on", value: alerts },
      { label: "IPO reminders", value: reminders },
      { label: "Alert emails, 7 days", value: sent },
      { label: "Failed emails, 7 days", value: failed },
    ],
    admins: users.filter(isAdminUser).map((u) => ({ id: u.id, email: u.email ?? u.id, me: u.id === myId })),
    recent: (recent.data ?? []) as Run[],
    warnings,
  };
}
