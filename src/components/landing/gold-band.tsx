"use client";
import Link from "next/link";
import { useRef } from "react";
import { money } from "@/lib/format";
import { useScrollProgress } from "./use-scroll-progress";

/** A coin tilts back and forth as you scroll. The prices stay exact. */
export function GoldBand({ price24, price22 }: { price24: number | null; price22: number | null }) {
  const ref = useRef<HTMLElement>(null);
  const progress = useScrollProgress(ref);
  // Swings to 55 degrees either way, so the coin is never seen edge-on.
  const turn = Math.sin(progress * Math.PI * 4) * 55;

  return (
    <section ref={ref} className="relative h-[240vh] bg-band text-onband">
      <div className="sticky top-[var(--nav)] flex h-[calc(100svh-var(--nav))] items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-5 md:px-8 lg:grid-cols-2">
          <div aria-hidden className="order-first mx-auto [perspective:1100px] lg:order-last">
            <div className="grid size-48 place-items-center rounded-full border-[10px] border-[#e09a00] bg-marigold shadow-[0_0_120px_-20px_#ffb627] sm:size-72 lg:size-96" style={{ transform: `rotateY(${turn}deg) rotateZ(${(1 - progress) * -14}deg)` }}>
              <div className="grid size-[78%] place-items-center rounded-full border-4 border-dashed border-night/40">
                <span className="font-display text-6xl font-bold text-night sm:text-8xl">₹</span>
              </div>
            </div>
          </div>
          <div>
            <h2 className="text-3xl font-bold leading-none md:text-6xl">Today&apos;s gold, five times a day</h2>
            {price24 && price22 ? (
              <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
                {([["24 karat per gram", price24], ["22 karat per gram", price22]] as const).map(([name, value]) => (
                  <div key={name}>
                    <dt className="text-sm text-onband/65">{name}</dt>
                    <dd className="font-display text-5xl font-bold tabular-nums text-gold md:text-7xl">{money(value, 0)}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="mt-6 text-onband/70">The rate could not be read just now.</p>}
            <p className="mt-5 max-w-md text-sm text-onband/65">An all-India estimate from the international price plus import duty. GST and making charges are extra.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/gold" className="btn bg-marigold text-night hover:bg-surface hover:text-ink">Gold rates and alerts</Link>
              <Link href="/gold-funds" className="btn border border-onband/30 hover:bg-onband/10">Gold funds and ETFs</Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
