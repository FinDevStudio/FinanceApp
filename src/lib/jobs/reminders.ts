import type { SupabaseClient } from "@supabase/supabase-js";
import { indiaToday } from "@/lib/core/ipo";
import { DEFAULT_CLOSE_TIME, dueReminder, reminderLine, type ReminderChoice } from "@/lib/core/reminders";
import { emailReady, sendReminderEmail } from "./email";

type Stored = ReminderChoice & { id: string; user_id: string; ipo: { name: string; issue_status: string | null } };

/** Emails everyone whose closing reminder has come due. Safe to run as often as you like. */
export async function sendDueReminders(db: SupabaseClient, now = new Date()) {
  const today = indiaToday(now);
  const closeTime = /^\d{2}:\d{2}$/.test(process.env.IPO_CLOSE_TIME ?? "") ? process.env.IPO_CLOSE_TIME! : DEFAULT_CLOSE_TIME;
  const { data, error } = await db.from("ipo_reminders").select("*,ipo:ipos!inner(name,issue_status,close_date)").eq("ipo.close_date", today).limit(1000);
  // Nothing to do until the reminders table has been added.
  if (error?.code === "PGRST205" || error?.code === "42P01") return { checked: 0, due: 0, emails: 0, failed: 0 };
  if (error) throw new Error(error.message);

  const due = (data as unknown as Stored[])
    .filter((r) => !/withdrawn|cancelled/i.test(r.ipo.issue_status ?? ""))
    .flatMap((r) => { const kind = dueReminder(r, today, now.getTime(), closeTime); return kind ? [{ r, kind }] : []; });
  const result = { checked: data.length, due: due.length, emails: 0, failed: 0 };
  if (!due.length) return result;
  if (!emailReady()) throw new Error("Reminders are due, but email is not set up");

  for (const { r, kind } of due) {
    const column = `${kind}_sent_at`;
    // Claim it first, so two runs at once cannot send the same reminder twice.
    const claim = await db.from("ipo_reminders").update({ [column]: now.toISOString() }).eq("id", r.id).is(column, null).select("id");
    if (claim.error) throw new Error(claim.error.message);
    if (!claim.data.length) continue;
    try {
      const { data: owner, error: ownerError } = await db.auth.admin.getUserById(r.user_id);
      if (ownerError) throw ownerError;
      if (!owner.user.email || !owner.user.email_confirmed_at) throw new Error("Email address is not confirmed");
      await sendReminderEmail(owner.user.email, reminderLine(kind, r.ipo.name, closeTime));
      result.emails++;
    } catch {
      // Released, so the next run tries again while the window is still open.
      await db.from("ipo_reminders").update({ [column]: null }).eq("id", r.id);
      result.failed++;
    }
  }
  return result;
}
