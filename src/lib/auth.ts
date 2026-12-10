import { redirect } from "next/navigation";
import { isAdminUser } from "@/lib/core/roles";
import { createClient } from "@/lib/supabase/server";

export type Viewer = { id: string; email: string; isAdmin: boolean };

/** The signed-in person, checked with Supabase rather than trusted from the cookie. */
export async function getViewer(): Promise<Viewer | null> {
  const db = await createClient();
  if (!db) return null;
  const { data } = await db.auth.getUser();
  return data.user ? { id: data.user.id, email: data.user.email ?? "", isAdmin: isAdminUser(data.user) } : null;
}

export async function requireViewer() {
  return (await getViewer()) ?? redirect("/login");
}

export async function requireAdmin() {
  const viewer = await requireViewer();
  if (!viewer.isAdmin) redirect("/dashboard");
  return viewer;
}
