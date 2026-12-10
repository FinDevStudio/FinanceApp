"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export function SignInPrompt({ returnTo, label = "Sign in", description = "Create a free account to save personal research and preferences.", className = "btn-primary", children }: { returnTo: string; label?: string; description?: string; className?: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const next = encodeURIComponent(returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/");
  return <>
    <button type="button" onClick={() => setOpen(true)} className={className}>{children ?? label}</button>
    {open && <div className="fixed inset-0 z-[60] grid place-items-center bg-night/60 p-4" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="sign-in-prompt-title" className="panel w-full max-w-sm p-6">
        <h2 id="sign-in-prompt-title" className="text-xl font-bold">Create a free account</h2>
        <p className="mt-2 text-sm text-muted">{description}</p>
        <div className="mt-5 flex flex-wrap gap-2"><Link href={`/login?next=${next}`} className="btn-primary">Sign in</Link><Link href={`/login?mode=signup&next=${next}`} className="btn border border-line">Create account</Link><button type="button" onClick={() => setOpen(false)} className="btn border border-line">Close</button></div>
      </section>
    </div>}
  </>;
}
