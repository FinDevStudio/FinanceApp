"use client";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { day, money } from "@/lib/format";

export type Point = { date: string; value: number };

const RANGES = [["1M", 31], ["6M", 183], ["1Y", 366], ["3Y", 1096], ["5Y", 1827], ["All", 0]] as const;

export function PriceChart({ points, label, color = "#7a5cf0" }: { points: Point[]; label: string; color?: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("1Y");
  const shown = useMemo(() => {
    const days = RANGES.find(([name]) => name === range)![1];
    if (!days || !points.length) return points;
    const from = new Date(Date.parse(points[points.length - 1].date.slice(0, 10)) - days * 86_400_000).toISOString().slice(0, 10);
    return points.filter((p) => p.date >= from);
  }, [points, range]);

  if (points.length < 2) {
    return <p className="rounded-xl bg-canvas p-6 text-sm text-muted">There {points.length ? "is only one saved price" : "are no saved prices"} so far. The chart appears once there are at least two.</p>;
  }
  const first = shown[0].value, last = shown[shown.length - 1].value;
  const change = ((last - first) / first) * 100;
  const full = RANGES.find(([name]) => name === range)![1];
  const covered = (Date.parse(shown[shown.length - 1].date.slice(0, 10)) - Date.parse(shown[0].date.slice(0, 10))) / 86_400_000;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <strong className={change >= 0 ? "text-brand" : "text-magenta"}>{change >= 0 ? "+" : ""}{change.toFixed(2)}%</strong>{" "}
          {full && covered < full * 0.9 ? `since ${day(shown[0].date)}` : `from ${day(shown[0].date)} to ${day(shown[shown.length - 1].date)}`}
        </p>
        <div role="group" aria-label="Time range" className="flex gap-1">
          {RANGES.map(([name]) => (
            <button key={name} type="button" aria-pressed={range === name} onClick={() => setRange(name)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${range === name ? "bg-ink text-canvas" : "text-muted hover:text-ink"}`}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 h-72 md:h-96">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={shown} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d: string) => day(d, covered > 366)} minTickGap={48} tick={{ fontSize: 11 }} tickLine={false} axisLine />
            <YAxis domain={["auto", "auto"]} width={64} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v: number) => money(v, 0)} />
            <Tooltip contentStyle={{ background: "rgb(var(--surface))", border: "1px solid rgb(var(--line))", borderRadius: 12 }} itemStyle={{ color: "rgb(var(--ink))" }} labelFormatter={(d) => day(String(d))} formatter={(v) => [money(Number(v)), label]} />
            <Area key={range} type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} fill={color} fillOpacity={0.1} dot={false} animationDuration={900} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
