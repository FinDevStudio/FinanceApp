"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { Series } from "@/lib/landing-data";
import { clamp, ease, lerp, progressOf, range, reducedMotion, useFrame } from "./motion";
import s from "./peaks.module.css";

const GAP = 1.05;
const NEAR = 3.9;
const SLOPE = 16;
const percent = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;

/** Fly over a mountain range in which every ridge is one fund's real price history. */
export function Flight({ series, selected, onSelect }: { series: Series[]; selected: number | null; onSelect: (i: number | null) => void }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const captions = useRef<(HTMLParagraphElement | null)[]>([]);
  const state = useRef({ px: -1, py: -1, hover: null as number | null, camX: 0, travel: 0, lift: [] as number[], born: 0 });
  const [hover, setHover] = useState<number | null>(null);

  const ridges = useMemo(() => {
    // Every ridge is the gain or loss since a year ago, on one shared scale, so heights can be compared.
    const gains = series.map((item) => item.values.map((v) => v / item.values[0] - 1));
    const lo = Math.min(...gains.flat()), hi = Math.max(...gains.flat());
    return gains.map((points) => {
      const heights = points.map((v) => 0.12 + 0.88 * ((v - lo) / (hi - lo || 1)));
      // Slopes down to the ground are added outside the year, so no real price is flattened.
      const slope = (to: number) => Array.from({ length: SLOPE }, (_, i) => to * ease(i / SLOPE));
      return [...slope(heights[0]), ...heights, ...slope(heights[heights.length - 1]).reverse()];
    });
  }, [series]);

  useFrame((time) => {
    const el = canvas.current, box = section.current;
    if (!el || !box) return;
    const bounds = box.getBoundingClientRect();
    if (bounds.bottom < 0) return;
    const night = document.documentElement.dataset.theme === "dark";
    const st = state.current, still = reducedMotion();
    if (!st.born) st.born = time;
    const ratio = Math.min(devicePixelRatio, 2);
    const w = el.clientWidth, h = el.clientHeight;
    if (el.width !== Math.round(w * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); }
    const ctx = el.getContext("2d")!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const p = progressOf(box);
    st.travel = still ? p : lerp(st.travel, p, 0.09);
    const travel = st.travel * Math.max(0, ridges.length - 7) * GAP;
    st.camX = lerp(st.camX, st.px < 0 || still ? 0 : (st.px / w - 0.5) * 0.9, 0.05);
    const focal = Math.max(h * 0.9, Math.min(w, h * 1.7) * 0.62);
    const horizon = h * lerp(0.46, 0.33, ease(range(st.travel, 0, 0.3)));
    const camY = 1.55;
    const half = Math.max(3.1, (w / focal) * 2.1);

    if (title.current) {
      title.current.style.transform = `translateY(${-st.travel * h * 0.9}px)`;
      title.current.style.opacity = String(1 - range(st.travel, 0.02, 0.2));
      title.current.style.fontStretch = `${lerp(62, 125, ease(clamp((time - st.born) / 1.8)))}%`;
    }
    [[0.2, 0.5], [0.58, 0.94]].forEach(([a, b], i) => {
      const caption = captions.current[i];
      if (!caption) return;
      const on = ease(range(st.travel, a, a + 0.07)) * (1 - ease(range(st.travel, b - 0.07, b)));
      caption.style.opacity = String(on);
      caption.style.transform = `translateY(${(1 - on) * 30}px)`;
    });

    // Work out which ridge is under the pointer, nearest first.
    let under: number | null = null;
    const shapes = ridges.map((points, i) => {
      const depth = NEAR + i * GAP - travel;
      if (depth < 1.7) return null;
      const grow = still ? 1 : ease(clamp((time - st.born - i * 0.045) / 1.4));
      st.lift[i] = lerp(st.lift[i] ?? 0, i === selected ? 1 : i === st.hover ? 0.45 : 0, 0.12);
      const scale = focal / depth;
      const amp = (1.62 + st.lift[i] * 0.6) * grow;
      // Shift ridges left and right so the range does not look stacked.
      const shift = Math.sin(i * 2.4) * 0.75;
      const xs: number[] = [], ys: number[] = [];
      points.forEach((v, n) => {
        const x = (n / (points.length - 1) - 0.5) * 2 * half;
        const ripple = still ? 0 : Math.sin(time * 1.1 + n * 0.16 + i * 0.8) * 0.012;
        xs.push(w / 2 + (x + shift - st.camX) * scale);
        ys.push(horizon + (camY - v * amp - ripple) * scale);
      });
      return { i, depth, xs, ys };
    });

    for (const shape of shapes) {
      if (!shape || under !== null || st.px < shape.xs[0] || st.px > shape.xs[shape.xs.length - 1]) continue;
      const n = shape.xs.findIndex((x) => x >= st.px);
      if (n > 0 && st.py >= lerp(shape.ys[n - 1], shape.ys[n], (st.px - shape.xs[n - 1]) / (shape.xs[n] - shape.xs[n - 1])) - 8) under = shape.i;
    }
    if (under !== st.hover) { st.hover = under; setHover(under); }

    for (let k = shapes.length - 1; k >= 0; k--) {
      const shape = shapes[k];
      if (!shape) continue;
      const { i, depth, xs, ys } = shape;
      const haze = range(depth, 4, 24);
      const fade = range(depth, 1.7, 3);
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let n = 1; n < xs.length; n++) ctx.lineTo(xs[n], ys[n]);
      const lit = st.lift[i] ?? 0;
      ctx.save();
      ctx.lineTo(xs[xs.length - 1], h + 40);
      ctx.lineTo(xs[0], h + 40);
      ctx.closePath();
      const top = Math.min(...ys);
      const fill = ctx.createLinearGradient(0, top, 0, top + focal / depth);
      // By day the ridges are graphite and hazy in the distance. At night they are nearly black against a glowing horizon.
      const [r0, g0, b0, r1, g1, b1] = night ? [22, 28, 34, 58, 70, 82] : [43, 54, 64, 120, 136, 150];
      const [r2, g2, b2, r3, g3, b3] = night ? [8, 10, 13, 34, 42, 52] : [27, 33, 40, 96, 110, 124];
      fill.addColorStop(0, `rgb(${lerp(r0, r1, haze) + lit * 190}, ${lerp(g0, g1, haze) + lit * 60}, ${lerp(b0, b1, haze) - lit * 160})`);
      fill.addColorStop(0.75, `rgb(${lerp(r2, r3, haze)}, ${lerp(g2, g3, haze)}, ${lerp(b2, b3, haze)})`);
      ctx.globalAlpha = fade;
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let n = 1; n < xs.length; n++) ctx.lineTo(xs[n], ys[n]);
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(0.8, 5.5 / depth) + lit * 2.5;
      ctx.strokeStyle = lit > 0.05 ? `rgba(255, ${lerp(255, 166, lit)}, ${lerp(255, 58, lit)}, ${fade})` : `rgba(255,255,255,${fade * lerp(0.92, 0.3, haze)})`;
      ctx.stroke();
      // Today's price: a lamp at the right end of the ridge.
      const end = xs.length - 1 - SLOPE;
      ctx.beginPath();
      ctx.arc(xs[end], ys[end], Math.max(1.4, 14 / depth) * (1 + lit), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(240, 166, 58, ${fade * lerp(1, 0.25, haze)})`;
      ctx.fill();
    }

    // Name and one-year return on the closest ridges, drawn after them so no ridge hides a label.
    ctx.font = `700 ${w < 700 ? 11 : 13}px ${getComputedStyle(el).fontFamily}`;
    ctx.textBaseline = "middle";
    const placed: { left: number; top: number; width: number }[] = [];
    // Nearest first: a farther label that would collide moves up out of the way.
    for (const shape of shapes) {
      if (!shape) continue;
      const alpha = range(shape.depth, 2.4, 3.4) * (1 - range(shape.depth, 8.5, 10.5)) * (still ? 1 : ease(clamp((time - st.born - 1) / 0.8)));
      if (alpha <= 0) continue;
      const item = series[shape.i];
      const text = `${item.name}  ${percent(item.change1y!)}`;
      const width = ctx.measureText(text).width + 18;
      // Spread labels sideways so neighbours do not sit on top of each other.
      const at = [0.24, 0.68, 0.44, 0.8, 0.32, 0.58][shape.i % 6] * w;
      const n = Math.max(1, shape.xs.findIndex((x) => x >= at));
      const left = clamp(at - width / 2, 6, w - width - 6);
      let top = shape.ys[n] - 30;
      while (placed.some((b) => Math.abs(b.top - top) < 25 && left < b.left + b.width + 4 && b.left < left + width + 4)) top -= 25;
      placed.push({ left, top, width });
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#f4f5f6";
      ctx.beginPath();
      ctx.roundRect(left, top, width, 22, 11);
      ctx.fill();
      ctx.fillStyle = "#1b2128";
      ctx.fillText(text, left + 9, top + 12);
      ctx.globalAlpha = 1;
    }

    if (tag.current) {
      tag.current.style.opacity = under === null ? "0" : "1";
      tag.current.style.transform = `translate(${clamp(st.px + 16, 8, w - 270)}px, ${clamp(st.py - 62, 8, h - 70)}px)`;
    }
  });

  const place = (e: React.PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    state.current.px = e.clientX - box.left;
    state.current.py = e.clientY - box.top;
  };
  const chosen = selected === null ? null : series[selected];
  const pointed = hover === null ? null : series[hover];
  const change = (v: number | null) => (v === null ? "Under a year old" : `${v >= 0 ? "Up" : "Down"} ${Math.abs(v).toFixed(1)}% in a year`);

  return (
    <section ref={section} className={s.flight}>
      <div className={s.stage}>
        <h1 ref={title} className={s.title}>Your money<br />has a shape</h1>
        <canvas ref={canvas} className={s.range} data-point={hover !== null || undefined}
          aria-label={`Mountain range of one year returns. ${series.map((f) => `${f.name} ${percent(f.change1y!)}`).join(", ")}`}
          onPointerMove={place} onPointerDown={place}
          onPointerLeave={() => { state.current.px = -1; state.current.py = -1; }}
          onClick={() => onSelect(state.current.hover)} />
        <div ref={tag} className={s.tag}>{pointed && <><strong>{pointed.name}</strong><span>{change(pointed.change1y)}</span></>}</div>
        <p ref={(el) => { captions.current[0] = el; }} className={s.caption}>Each ridge is a well-known fund over the past year. Higher means it gained more.</p>
        <p ref={(el) => { captions.current[1] = el; }} className={s.caption}>Point at one to read it. Click to climb it.</p>
        {chosen && (
          <aside className={s.card} key={chosen.code}>
            <button onClick={() => onSelect(null)} aria-label="Close">×</button>
            <h3>{chosen.name}</h3>
            <p className={s.cardNav}>₹{chosen.values[chosen.values.length - 1].toFixed(2)}</p>
            <p>{change(chosen.change1y)}</p>
            <Link href={`/funds/${chosen.code}`}>Open full chart</Link>
          </aside>
        )}
        <p className={s.cue}>Scroll to fly</p>
      </div>
    </section>
  );
}
