import { NextResponse, type NextRequest } from "next/server";
import { allUsers } from "@/lib/admin-data";
import { getViewer } from "@/lib/auth";
import { isAdminUser } from "@/lib/core/roles";
import { adminClient } from "@/lib/supabase/admin";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Gives an account admin access, creating it first if there is none. */
export async function POST(request: NextRequest) {
  if (!(await getViewer())?.isAdmin) return refuse("Only an admin can add admins.", 403);
  const body = (await request.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refuse("Enter a valid email address.", 400);

  const db = adminClient();
  const existing = (await allUsers(db)).find((u) => u.email?.toLowerCase() === email);
  if (existing) {
    // An unconfirmed address may have been registered by someone who does not own it.
    if (!existing.email_confirmed_at) return refuse("That account has not confirmed its email yet. Ask them to confirm, then try again.", 409);
    const { error } = await db.auth.admin.updateUserById(existing.id, { app_metadata: { ...existing.app_metadata, role: "admin" } });
    return error ? refuse(error.message, 500) : NextResponse.json({ message: `${email} is now an admin.` });
  }
  if (password.length < 8) return refuse("This email has no account yet. Enter a password of 8 or more characters to create one.", 400);
  const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: "admin" } });
  return error ? refuse(error.message, 500) : NextResponse.json({ message: `Created ${email} as an admin.` });
}

/** Takes admin access away. The account itself stays. */
export async function DELETE(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return refuse("Only an admin can remove admins.", 403);
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (id === viewer.id) return refuse("You cannot remove your own access.", 400);
  const db = adminClient();
  const user = (await allUsers(db)).find((u) => u.id === id);
  if (!user || !isAdminUser(user)) return refuse("That admin was not found.", 404);
  const { error } = await db.auth.admin.updateUserById(id, { app_metadata: { ...user.app_metadata, role: null } });
  return error ? refuse(error.message, 500) : NextResponse.json({ ok: true });
}
