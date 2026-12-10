import type { Metadata } from "next";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WatchlistView, type WatchItem } from "./view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My Watchlist", robots: { index: false, follow: false } };

export default async function WatchlistPage() {
  const viewer = await requireViewer();
  const db = await createClient();
  if (!db) return <WatchlistView items={[]} />;
  const { data: list } = await db.from("user_watchlists").select("id").eq("user_id", viewer.id).eq("name", "My Watchlist").maybeSingle();
  if (!list) return <WatchlistView items={[]} />;
  const { data } = await db.from("user_watchlist_schemes").select("scheme_id,scheme:mutual_fund_schemes(scheme_code,scheme_name,nav,nav_date,category,plan_type,option_type)").eq("watchlist_id", list.id).order("created_at", { ascending: false });
  const items = (data ?? []).flatMap((row: any) => row.scheme ? [{ watchlistId: list.id, schemeId: row.scheme_id, ...row.scheme }] : []) as WatchItem[];
  return <WatchlistView items={items} />;
}
