"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { ThemeSwitch } from "@/components/theme-switch";
import { isAdminUser } from "@/lib/core/roles";
import { createClient } from "@/lib/supabase/client";

const links = [
  ["/funds", "Funds"],
  ["/stocks", "Stocks"],
  ["/etfs", "ETFs"],
  ["/credit-cards", "Cards"],
  ["/overlap", "Overlap"],
  ["/gold", "Gold"],
  ["/ipo", "IPOs"],
  ["/news", "News"],
  ["/learn", "Learn"],
] as const;

export function SiteNav() {
  const path = usePathname();
  const [viewer, setViewer] = useState<{ admin: boolean; email: string } | null>(null);
  const [open, setOpen] = useState(false);
  const onBand = path === "/";
  const returning = path === "/login" || path.startsWith("/auth/") ? "/start" : path;
  const authQuery = `next=${encodeURIComponent(returning)}`;

  useEffect(() => {
    try {
      const db = createClient();
      const read = (user: { email?: string | null; app_metadata?: Record<string, unknown> } | null | undefined) => setViewer(user ? { admin: isAdminUser(user), email: user.email ?? "" } : null);
      db.auth.getUser().then(({ data }) => read(data.user));
      const { data } = db.auth.onAuthStateChange((_event, session) => read(session?.user));
      return () => data.subscription.unsubscribe();
    } catch {
      // Supabase is not configured, so nobody can be signed in.
    }
  }, []);

  async function signOut() {
    try { await createClient().auth.signOut(); } finally { location.assign(path); }
  }

  const pill = `grid h-10 w-10 place-items-center rounded-full border ${onBand ? "border-onband/25" : "border-ink/20"}`;
  return (
    <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${onBand ? "border-onband/10 bg-band text-onband" : "border-line bg-canvas/90 text-ink"}`}>
      <nav className="mx-auto flex h-[var(--nav)] max-w-7xl flex-wrap content-center items-center justify-between gap-x-5 gap-y-1 px-5 md:px-8" aria-label="Main navigation">
        <Link href="/" className="font-display text-xl font-bold tracking-tight">fundscope</Link>
        <div className="order-last -mx-2 flex w-[calc(100%+1rem)] gap-1 overflow-x-auto [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:flex-1">
          {links.map(([href, label]) => {
            const here = path === href || path.startsWith(`${href}/`);
            return <Link key={href} href={href} aria-current={here ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${here ? (onBand ? "bg-onband text-band" : "bg-ink text-canvas") : onBand ? "text-onband/70 hover:text-onband" : "text-muted hover:text-ink"}`}>{label}</Link>;
          })}
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitch />
          <div className="relative">
            <button type="button" className={pill} aria-label="Open account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}><UserRound size={19} /></button>
            {open && <div role="menu" className="absolute right-0 top-12 z-50 min-w-52 rounded-2xl border border-line bg-canvas p-2 text-ink shadow-xl">
              {viewer ? <>
                <p className="truncate px-3 py-2 text-xs text-muted">{viewer.email}</p>
                <Link role="menuitem" onClick={() => setOpen(false)} href="/dashboard" className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">My Profile</Link>
                <Link role="menuitem" onClick={() => setOpen(false)} href="/watchlist" className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">My Watchlist</Link>
                <Link role="menuitem" onClick={() => setOpen(false)} href="/alerts" className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">My Alerts</Link>
                <Link role="menuitem" onClick={() => setOpen(false)} href="/overlap/my-portfolio" className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">My Portfolio (CAS)</Link>
                {viewer.admin && <Link role="menuitem" onClick={() => setOpen(false)} href="/admin" className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">Admin</Link>}
                <button role="menuitem" onClick={signOut} className="block w-full rounded-xl px-3 py-2 text-left text-sm text-ember hover:bg-ink/5">Sign out</button>
              </> : <>
                <Link role="menuitem" onClick={() => setOpen(false)} href={`/login?${authQuery}`} className="block rounded-xl px-3 py-2 text-sm hover:bg-ink/5">Sign in</Link>
                <Link role="menuitem" onClick={() => setOpen(false)} href={`/login?mode=signup&${authQuery}`} className="block rounded-xl px-3 py-2 text-sm font-semibold text-brand hover:bg-ink/5">Create account</Link>
              </>}
            </div>}
          </div>
        </div>
      </nav>
    </header>
  );
}
