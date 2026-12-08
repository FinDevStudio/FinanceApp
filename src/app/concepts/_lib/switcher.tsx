"use client";
import Link from "next/link";

const designs = [["molten", "Molten"], ["peaks", "Peaks"], ["pop", "Pop"]] as const;

/** Preview-only bar for jumping between the designs. Remove it from the one you keep. */
export function Switcher({ current }: { current: (typeof designs)[number][0] }) {
  return (
    <nav aria-label="Design previews" className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 gap-1 rounded-full bg-black/80 p-1 text-xs font-semibold text-white shadow-lg backdrop-blur">
      {designs.map(([slug, label], i) => (
        <Link key={slug} href={`/concepts/${slug}`} aria-current={slug === current ? "page" : undefined}
          className={`whitespace-nowrap rounded-full px-3 py-2 ${slug === current ? "bg-white text-black" : "text-white/75 hover:text-white"}`}>
          {i + 1}. {label}
        </Link>
      ))}
      <Link href="/concepts" className="rounded-full px-3 py-2 text-white/75 hover:text-white">All</Link>
    </nav>
  );
}
