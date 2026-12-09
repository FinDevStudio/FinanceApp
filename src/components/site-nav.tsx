"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeSwitch } from "@/components/theme-switch";
import { createClient } from "@/lib/supabase/client";

const links = [
  ["/funds", "Funds"],
  ["/overlap", "Overlap"],
  ["/portfolio", "Portfolio lab"],
  ["/gold", "Gold"],
  ["/gold-funds", "Gold funds"],
  ["/ipo", "IPOs"],
  ["/alerts", "My alerts"],
] as const;

export function SiteNav() {
  const path = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const onBand = path === "/";

  useEffect(() => {
    try {
      const db = createClient();
      db.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
      const { data } = db.auth.onAuthStateChange((_event, session) => setEmail(session?.user.email ?? null));
      return () => data.subscription.unsubscribe();
    } catch {
      // Supabase is not configured, so nobody can be signed in.
    }
  }, []);

  // The design previews bring their own header.
  if (path.startsWith("/concepts")) return null;

  return (
    <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${onBand ? "border-onband/10 bg-band text-onband" : "border-line bg-canvas/85 text-ink"}`}>
      <nav className="mx-auto flex h-[var(--nav)] max-w-7xl flex-wrap content-center items-center justify-between gap-x-5 gap-y-1 px-5 md:px-8">
        <Link href="/" className="font-display text-xl font-bold tracking-tight">fundscope</Link>
        <div className="order-last -mx-2 flex w-[calc(100%+1rem)] gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,#000_85%,transparent)] [scrollbar-width:none] md:order-none lg:[mask-image:none] md:mx-0 md:w-auto md:flex-1">
          {links.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${path === href ? "bg-ink text-canvas" : onBand ? "text-onband/70 hover:text-onband" : "text-muted hover:text-ink"}`}>
              {label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitch />
          <Link href="/login" className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${onBand ? "border-onband/25" : "border-ink/20"}`}>
            {email ? "Account" : "Sign in"}
          </Link>
        </div>
      </nav>
    </header>
  );
}
