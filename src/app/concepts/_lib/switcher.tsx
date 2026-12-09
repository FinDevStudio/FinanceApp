"use client";
import Link from "next/link";

const designs = [["molten", "Molten"], ["peaks", "Peaks"], ["pop", "Pop"], ["vault", "Vault"], ["city", "City"], ["terminal", "Terminal"], ["rupee", "Rupee"]] as const;

/** Preview-only bar for jumping between the designs. Remove it from the one you keep. */
export function Switcher({ current }: { current: string }) {
  return (
    <nav aria-label="Design previews" className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 gap-0.5 rounded-full bg-black/80 p-1 sm:gap-1 text-xs font-semibold text-white shadow-lg backdrop-blur">
      {designs.map(([slug, label], i) => (
        <Link key={slug} href={`/concepts/${slug}`} aria-label={`${i + 1}. ${label}`} aria-current={slug === current ? "page" : undefined}
          className={`whitespace-nowrap rounded-full px-2.5 py-2 sm:px-3 ${slug === current ? "bg-white text-black" : "text-white/75 hover:text-white"}`}>
          {i + 1}
          {/* On a phone only the design you are on keeps its name, so all of them fit. */}
          <span className={slug === current ? undefined : "hidden sm:inline"}>. {label}</span>
        </Link>
      ))}
      <Link href="/concepts" className="rounded-full px-2.5 py-2 text-white/75 hover:text-white sm:px-3">All</Link>
    </nav>
  );
}
