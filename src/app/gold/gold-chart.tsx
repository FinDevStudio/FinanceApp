"use client";
import { useState } from "react";
import { PriceChart } from "@/components/price-chart";
import type { GoldReading } from "@/lib/market";

export function GoldChart({ readings }: { readings: GoldReading[] }) {
  const [karat, setKarat] = useState<"price_24k" | "price_22k">("price_24k");
  const label = karat === "price_24k" ? "24K" : "22K";
  return (
    <section className="panel p-5 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">{label} gold, per gram</h2>
        <div role="group" aria-label="Purity" className="flex gap-1">
          {([["price_24k", "24 karat"], ["price_22k", "22 karat"]] as const).map(([key, name]) => (
            <button key={key} type="button" aria-pressed={karat === key} onClick={() => setKarat(key)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${karat === key ? "bg-sun text-night" : "text-muted hover:text-ink"}`}>{name}</button>
          ))}
        </div>
      </div>
      <PriceChart points={readings.map((r) => ({ date: r.captured_at, value: r[karat] }))} label={`${label} per gram`} color="#d08a1e" />
    </section>
  );
}
