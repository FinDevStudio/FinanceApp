import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Only the addresses in ADMIN_EMAILS may change IPO records. */
async function isAdmin() {
  const db = await createClient();
  const user = db ? (await db.auth.getUser()).data.user : null;
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email && user.email_confirmed_at && admins.includes(user.email.toLowerCase()));
}

const TEXT = ["name", "symbol", "issue_size", "info_url"] as const;
const DATES = ["open_date", "close_date", "allotment_date", "listing_date"] as const;
const NUMBERS = ["price_min", "price_max", "lot_size", "min_amount", "sub_total", "sub_qib", "sub_nii", "sub_retail", "rumoured_premium"] as const;

export async function GET() {
  return NextResponse.json({ admin: await isAdmin() });
}

export async function POST(request: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Only an admin can change IPOs." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, string> | null;
  if (!body) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  const row: Record<string, string | number | null> = { kind: body.kind === "SME" ? "SME" : "Mainboard" };
  for (const key of TEXT) row[key] = String(body[key] ?? "").trim().slice(0, 300) || null;
  for (const key of DATES) {
    const value = String(body[key] ?? "");
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NextResponse.json({ error: `${key} is not a date.` }, { status: 400 });
    row[key] = value || null;
  }
  for (const key of NUMBERS) {
    const value = String(body[key] ?? "").trim();
    const number = Number(value);
    // A premium can be negative; nothing else can.
    if (value && (!Number.isFinite(number) || (number < 0 && key !== "rumoured_premium"))) return NextResponse.json({ error: `${key} is not a valid number.` }, { status: 400 });
    row[key] = value ? number : null;
  }
  if (!row.name) return NextResponse.json({ error: "Enter the company name." }, { status: 400 });
  if (row.info_url && !/^https:\/\//i.test(String(row.info_url))) return NextResponse.json({ error: "The link must start with https://" }, { status: 400 });

  const db = adminClient();
  const now = new Date().toISOString();
  const old = body.id ? (await db.from("ipos").select("sub_total,sub_qib,sub_nii,sub_retail,rumoured_premium").eq("id", body.id).single()).data : null;
  // Stamp the time only when a figure actually changes.
  const changed = (keys: string[]) => keys.some((k) => (old?.[k as keyof typeof old] ?? null) != row[k]);
  if (changed(["sub_total", "sub_qib", "sub_nii", "sub_retail"])) row.sub_updated_at = now;
  if (changed(["rumoured_premium"])) row.rumoured_updated_at = now;
  row.updated_at = now;

  const { error } = body.id ? await db.from("ipos").update(row).eq("id", body.id) : await db.from("ipos").insert(row);
  if (error) return NextResponse.json({ error: "Could not save. Has the new database migration been run?" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Only an admin can change IPOs." }, { status: 403 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
  const { error } = await adminClient().from("ipos").delete().eq("id", id);
  return error ? NextResponse.json({ error: "Could not delete." }, { status: 500 }) : NextResponse.json({ ok: true });
}
