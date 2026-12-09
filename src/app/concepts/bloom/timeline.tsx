"use client";
import { forwardRef, useImperativeHandle, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { day, money } from "@/lib/format";
import { clamp } from "../_lib/motion";
import { signed, snapPrice } from "./scenes";
import type { Day } from "./tree";
import styles from "./bloom.module.css";

/** Line colours match the leaves: near the high, new high, 5 to 10% below, further below. */
const LINE = ["#8fe377", "#ff5d8f", "#ffc53d", "#c4682c"];

type Props = {
  name: string;
  summary: string;
  dates: string[];
  values: number[];
  days: Day[];
  hidden: boolean;
  /** When set, dragging the chart moves this price instead of moving through time. */
  target: number | null;
  onTarget: (price: number) => void;
  onScrub: (fraction: number) => void;
  onReplay: () => void;
  onSave: () => void;
};

export type TimelineHandle = { show: (index: number) => void };

export const Timeline = forwardRef<TimelineHandle, Props>(function Timeline(
  { name, summary, dates, values, days, hidden, target, onTarget, onScrub, onReplay, onSave }, ref,
) {
  const dateText = useRef<HTMLSpanElement>(null);
  const priceText = useRef<HTMLElement>(null);
  const changeText = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const clip = useRef<SVGRectElement>(null);
  const chart = useRef<HTMLDivElement>(null);
  const shown = useRef(0);

  const low = Math.min(...values), high = Math.max(...values);
  const yOf = (value: number) => 96 - ((value - low) / (high - low || 1)) * 88;
  const last = Math.max(1, values.length - 1);

  const paths = useMemo(() => {
    const d = ["", "", "", ""];
    const point = (i: number) => `${((i / last) * 1000).toFixed(1)} ${yOf(values[i]).toFixed(1)}`;
    for (let i = 1; i < values.length; i++) d[days[i].kind] += `M${point(i - 1)}L${point(i)}`;
    return d;
    // yOf and last come from values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, days]);

  useImperativeHandle(ref, () => {
    let drawn = -1;
    return {
      show(index: number) {
        const i = clamp(index, 0, values.length - 1);
        if (i === drawn || !dateText.current) return;
        drawn = shown.current = i;
        dateText.current.textContent = day(dates[i]);
        priceText.current!.textContent = money(values[i]);
        changeText.current!.textContent = `${signed(days[i].change, 2)} that day`;
        head.current!.style.left = `${(i / last) * 100}%`;
        dot.current!.style.top = `${yOf(values[i])}%`;
        clip.current!.setAttribute("width", String((i / last) * 1000));
        chart.current!.setAttribute("aria-valuenow", String(i));
        chart.current!.setAttribute("aria-valuetext", `${day(dates[i])}, ${money(values[i])}`);
      },
    };
    // yOf and last come from values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates, values, days]);

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (target === null) onScrub(clamp((event.clientX - box.left) / box.width));
    else onTarget(snapPrice(low + ((96 - ((event.clientY - box.top) / box.height) * 100) / 88) * (high - low), values));
  };

  const keys = (event: KeyboardEvent) => {
    const way = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!way) return;
    event.preventDefault();
    const stride = event.shiftKey ? 20 : 1;
    if (target === null) onScrub(clamp((shown.current + way * stride) / last));
    else onTarget(snapPrice(target + way * stride * ((high - low) / 200), values));
  };

  return (
    <div className={styles.timeline} data-hidden={hidden || undefined} data-ui>
      <div className={styles.readout}>
        <p className={styles.fundLine}><strong>{name}</strong><span>{summary}</span></p>
        <p className={styles.dayLine}><span ref={dateText} /><b ref={priceText} /><span ref={changeText} /></p>
        <div className={styles.actions}>
          <button type="button" onClick={onReplay}>Replay</button>
          <button type="button" onClick={onSave}>Save this tree</button>
        </div>
      </div>
      <div ref={chart} className={styles.chart} data-price={target !== null || undefined}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
        role="slider" tabIndex={0} onKeyDown={keys}
        aria-label={target === null ? "Day shown on the tree" : "Your alert price"}
        aria-valuemin={0} aria-valuemax={values.length - 1}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="bloom-grown"><rect ref={clip} x="0" y="-10" width="1000" height="120" /></clipPath></defs>
          {paths.map((d, kind) => <path key={`faint-${kind}`} d={d} stroke={LINE[kind]} className={styles.faint} />)}
          <g clipPath="url(#bloom-grown)">
            {paths.map((d, kind) => <path key={kind} d={d} stroke={LINE[kind]} />)}
          </g>
        </svg>
        <div ref={head} className={styles.head}><span ref={dot} /></div>
        {target !== null && (
          <div className={styles.target} style={{ top: `${yOf(target)}%` }}><span>{money(target)}</span></div>
        )}
      </div>
    </div>
  );
});
