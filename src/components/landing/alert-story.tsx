"use client";
import Link from "next/link";
import { useRef } from "react";
import { useScrollProgress } from "./use-scroll-progress";

// A made-up price path, so the idea can be shown without implying anything about a real fund.
const PRICES = [100, 103, 101, 106, 109, 107, 112, 110, 105, 108, 103, 99, 101, 96, 93, 95, 91, 88, 90, 94, 97, 95, 99, 104];
const TARGET = 92;

const x = (i: number) => (i / (PRICES.length - 1)) * 1000;
const y = (v: number) => 380 - ((v - 82) / 34) * 360;
const path = PRICES.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");

/** The price draws itself as you scroll; when it reaches your target, the email arrives. */
export function AlertStory() {
  const ref = useRef<HTMLElement>(null);
  const progress = useScrollProgress(ref);
  const drawn = Math.min(1, progress * 1.3);
  const at = drawn * (PRICES.length - 1);
  const i = Math.min(PRICES.length - 2, Math.floor(at));
  const price = PRICES[i] + (PRICES[i + 1] - PRICES[i]) * (at - i);
  const crossed = PRICES.findIndex((v) => v <= TARGET);
  const sent = at >= crossed - 0.4;

  return (
    <section ref={ref} className="relative h-[300vh] bg-story text-onstory">
      <div className="sticky top-[var(--nav)] flex h-[calc(100svh-var(--nav))] flex-col justify-center overflow-hidden">
        <div className="mx-auto w-full max-w-7xl px-5 md:px-8">
          <h2 className="max-w-3xl text-3xl font-bold leading-none md:text-6xl">Stop checking. Get an email when it matters.</h2>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Example price</p>
              <p className="font-display text-5xl font-bold tabular-nums md:text-8xl">₹{price.toFixed(2)}</p>
            </div>
            <div aria-live="polite" className={`w-full max-w-sm rounded-2xl bg-onstory p-4 text-story shadow-card transition-all duration-500 ${sent ? "translate-y-0 rotate-0 opacity-100" : "translate-y-8 rotate-3 opacity-0"}`}>
              <p className="text-xs text-story/70">New email from Fundscope</p>
              <p className="mt-1 font-semibold">Your fund fell to your ₹{TARGET} target</p>
            </div>
          </div>
          <svg viewBox="0 0 1000 400" preserveAspectRatio="none" className="mt-5 h-[32vh] w-full" role="img" aria-label={`An example price falling to a target of ${TARGET} rupees, which triggers an email`}>
            <defs><clipPath id="price-drawn"><rect x="0" y="-20" width={drawn * 1000} height="440" /></clipPath></defs>
            <line x1="0" x2="1000" y1={y(TARGET)} y2={y(TARGET)} stroke="currentColor" strokeWidth="1.5" strokeDasharray="8 7" vectorEffect="non-scaling-stroke" />
            <g clipPath="url(#price-drawn)">
              <path d={`${path}L1000,400L0,400Z`} fill="#f0529c" fillOpacity=".25" />
              <path d={path} fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </g>
            <line x1="0" x2="1000" y1="400" y2="400" stroke="currentColor" />
          </svg>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>Target price, percentage drop, or a daily, weekly or monthly update.</p>
            <Link href="/funds" className="btn bg-onstory text-story hover:opacity-85">Set an alert</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
