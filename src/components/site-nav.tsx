"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeSwitch } from "@/components/theme-switch";
import { isAdminUser } from "@/lib/core/roles";
import { createClient } from "@/lib/supabase/client";

const links = [
  ["/funds", "Funds"],
  ["/overlap", "Overlap"],
  ["/gold", "Gold"],
  ["/ipo", "IPOs"],
  ["/news", "News"],
] as const;

export function SiteNav() {
  const path = usePathname();
  const [viewer, setViewer] = useState<{ admin: boolean } | null>(null);
  const onBand = path === "/";

  useEffect(() => {
    try {
      const db = createClient();
      const read = (user: Parameters<typeof isAdminUser>[0]) => setViewer(user ? { admin: isAdminUser(user) } : null);
      db.auth.getUser().then(({ data }) => read(data.user));
      const { data } = db.auth.onAuthStateChange((_event, session) => read(session?.user));
      return () => data.subscription.unsubscribe();
    } catch {
      // Supabase is not configured, so nobody can be signed in.
    }
  }, []);

  async function signOut() {
    await createClient().auth.signOut();
    location.assign("/");
  }

  const mine = viewer ? [["/dashboard", "Dashboard"], ["/alerts", "Alerts"], ...(viewer.admin ? [["/admin", "Admin"]] : [])] : [];
  const pill = `whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${onBand ? "border-onband/25" : "border-ink/20"}`;

  return (
    <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${onBand ? "border-onband/10 bg-band text-onband" : "border-line bg-canvas/90 text-ink"}`}>
      <nav className="mx-auto flex h-[var(--nav)] max-w-7xl flex-wrap content-center items-center justify-between gap-x-5 gap-y-1 px-5 md:px-8">
        <Link href="/" className="font-display text-xl font-bold tracking-tight">fundscope</Link>
        <div className="order-last -mx-2 flex w-[calc(100%+1rem)] gap-1 overflow-x-auto [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:flex-1">
          {[...mine, ...links].map(([href, label]) => {
            const here = path === href || path.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={here ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${here ? (onBand ? "bg-onband text-band" : "bg-ink text-canvas") : onBand ? "text-onband/70 hover:text-onband" : "text-muted hover:text-ink"}`}>
                {label}
              </Link>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitch />
          {viewer ? <button type="button" onClick={signOut} className={pill}>Sign out</button> : <Link href="/login" className={pill}>Sign in</Link>}
        </div>
      </nav>
    </header>
  );
}
