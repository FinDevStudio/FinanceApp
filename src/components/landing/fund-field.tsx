"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { PLAN_LABELS, TYPE_LABELS, type FundStats } from "@/lib/fund-stats";

const COLORS = {
  dark: ["#ffb627", "#3dccf0", "#f0529c", "#b7a6ff", "#c3e45b"],
  // Deeper versions, so the dots still show on a pale background.
  light: ["#c97c00", "#067fa8", "#cf2072", "#5a3fd1", "#5c8500"],
};
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

type Label = { x: number; y: number; title: string; count: number };
type Circle = { x: number; y: number; r: number; name: string; count: number };
type Box = { x: number; y: number; w: number; h: number };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const shortName = (name: string) => name.replace(/ Mutual Fund$/i, "").replace(/ Mahindra/, "");

/** Bottom-aligned columns whose heights are proportional to their counts. */
function columns(box: Box, members: number[][], titles: readonly string[], out: Float32Array) {
  const gap = box.w < 600 ? 8 : 24;
  const width = (box.w - gap * (members.length - 1)) / members.length;
  const biggest = Math.max(1, ...members.map((m) => m.length));
  const height = box.h - 72;
  const step = Math.sqrt((width * height) / biggest) * 0.98;
  const perRow = Math.max(1, Math.floor(width / step));
  const rowStep = Math.min(step, height / Math.ceil(biggest / perRow));
  const labels: Label[] = [];
  members.forEach((ids, c) => {
    const left = box.x + c * (width + gap);
    const bottom = box.y + box.h;
    ids.forEach((id, i) => {
      out[id * 2] = left + (i % perRow) * (width / perRow);
      out[id * 2 + 1] = bottom - Math.floor(i / perRow) * rowStep;
    });
    // The label sits just above the column's top row.
    labels.push({ x: left, y: bottom - (Math.ceil(ids.length / perRow) - 1) * rowStep - 10, title: titles[c], count: ids.length });
  });
  return labels;
}

/** One round cluster per fund house, packed outward from the centre. */
function clusters(box: Box, members: number[][], names: string[], out: Float32Array) {
  const placed: Circle[] = [];
  const stretch = Math.max(0.6, Math.min(1.8, box.w / box.h));
  members.forEach((ids, a) => {
    const r = Math.sqrt(ids.length) + 1.5;
    let x = 0, y = 0;
    for (let t = 0; ; t += 0.25) {
      x = Math.cos(t) * t * 0.7 * stretch;
      y = Math.sin(t) * t * 0.7;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r)) break;
    }
    placed.push({ x, y, r, name: names[a], count: ids.length });
  });
  const minX = Math.min(...placed.map((p) => p.x - p.r)), maxX = Math.max(...placed.map((p) => p.x + p.r));
  const minY = Math.min(...placed.map((p) => p.y - p.r)), maxY = Math.max(...placed.map((p) => p.y + p.r));
  const scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
  const circles = placed.map((p) => ({
    ...p,
    x: box.x + box.w / 2 + (p.x - (minX + maxX) / 2) * scale,
    y: box.y + box.h / 2 + (p.y - (minY + maxY) / 2) * scale,
    r: p.r * scale,
  }));
  members.forEach((ids, a) => {
    const c = circles[a];
    ids.forEach((id, i) => {
      const radius = Math.sqrt((i + 0.5) / ids.length) * Math.max(1, c.r - 2);
      out[id * 2] = c.x + Math.cos(i * GOLDEN) * radius;
      out[id * 2 + 1] = c.y + Math.sin(i * GOLDEN) * radius;
    });
  });
  return circles;
}

export function FundField({ stats }: { stats: FundStats }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const copy = useRef<(HTMLDivElement | null)[]>([]);
  const labelLayers = useRef<(HTMLDivElement | null)[]>([]);
  const ticks = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // One particle per fund.
    const type: number[] = [], plan: number[] = [], amc: number[] = [];
    for (const [t, p, a, n] of stats.groups) for (let i = 0; i < n; i++) { type.push(t); plan.push(p); amc.push(a); }
    const n = type.length;

    // Repeatable randomness, so the picture is the same on every visit.
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const size = Float32Array.from({ length: n }, () => 0.7 + random() * 0.6);
    const bend = Float32Array.from({ length: n }, () => (random() - 0.5) * 0.7);
    const nudge = Float32Array.from({ length: n * 2 }, () => random() - 0.5);
    const fall = Float32Array.from({ length: n * 2 }, () => random());

    const group = (key: number[], count: number) => {
      const out: number[][] = Array.from({ length: count }, () => []);
      for (let i = 0; i < n; i++) out[key[i]].push(i);
      return out;
    };
    const byType = group(type, TYPE_LABELS.length);
    const byPlan = group(plan, PLAN_LABELS.length);
    const byAmc = group(amc, stats.amcs.length);
    const delay = Float32Array.from({ length: n }, (_, i) => (order[i] / n) * 0.35);

    const layouts = [0, 1, 2, 3].map(() => new Float32Array(n * 2));
    let circles: Circle[] = [];
    let w = 0, h = 0, spiral = { x: 0, y: 0, r: 0 };
    const mouse = { x: -999, y: -999 };

    const writeLabels = (layer: HTMLDivElement, labels: Label[]) => {
      layer.replaceChildren(...labels.map((l) => {
        const node = document.createElement("div");
        node.className = "absolute -translate-y-full text-xs leading-tight text-onband/70 md:text-sm";
        node.style.left = `${l.x}px`;
        node.style.top = `${l.y}px`;
        const count = document.createElement("strong");
        count.className = "block font-display text-lg text-onband md:text-3xl";
        count.textContent = l.count.toLocaleString("en-IN");
        node.append(count, l.title);
        return node;
      }));
    };

    // The biggest fund houses are named on the picture, so touch screens see them too.
    const writeNames = (layer: HTMLDivElement, list: Circle[], wide: boolean) => {
      const named = list.slice(0, wide ? 7 : 4).filter((c) => c.r > 24);
      layer.replaceChildren(...named.map((c) => {
        const node = document.createElement("div");
        node.className = "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-ink ring-1 ring-ink/15 md:text-xs";
        node.style.left = `${c.x}px`;
        node.style.top = `${c.y}px`;
        node.textContent = shortName(c.name);
        return node;
      }));
    };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth; h = el.clientHeight;
      el.width = w * dpr; el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wide = window.innerWidth >= 1024;
      const box: Box = wide
        ? { x: w * 0.47, y: 40, w: w * 0.5, h: h - 90 }
        : { x: 16, y: h * 0.46, w: w - 32, h: h * 0.5 };
      spiral = wide
        ? { x: w * 0.73, y: h * 0.5, r: Math.min(w * 0.25, h * 0.45) }
        : { x: w * 0.5, y: h * 0.72, r: Math.min(w * 0.48, h * 0.27) };
      writeLabels(labelLayers.current[0]!, columns(box, byType, TYPE_LABELS, layouts[1]));
      writeLabels(labelLayers.current[1]!, columns(box, byPlan, PLAN_LABELS, layouts[2]));
      circles = clusters(box, byAmc, stats.amcs, layouts[3]);
      writeNames(labelLayers.current[2]!, circles, wide);
    };

    const total = stats.total;
    let frame = 0, shown = 0, visible = true, start = -1;
    const draw = (time: number) => {
      if (start < 0) start = time;
      const rect = section.current!.getBoundingClientRect();
      const raw = clamp(-rect.top / Math.max(1, rect.height - window.innerHeight)) * 3;
      // Hold each arrangement for a while, then travel to the next.
      const base = Math.min(2, Math.floor(raw));
      const target = raw >= 3 ? 3 : base + clamp((raw - base - 0.2) / 0.6);
      shown += (target - shown) * (still ? 1 : 0.12);
      const from = Math.min(2, Math.floor(shown));
      const local = still ? Math.round(shown - from) : shown - from;

      // Opening: the funds fall in from above and settle into a sunflower, centre first.
      const intro = still ? 1 : (time - start) / 2600;
      if (counter.current && intro <= 1.2) {
        counter.current.textContent = Math.round(total * easeOut(clamp(intro / 0.9))).toLocaleString("en-IN");
      }
      const spin = still ? 0 : (time - start) * 0.00003;
      const spacing = spiral.r * Math.sqrt(Math.PI / n);
      const wave = still ? 0 : clamp(intro - 0.8);
      for (let i = 0; i < n; i++) {
        const k = order[i];
        const share = Math.sqrt((k + 0.5) / n);
        // A slow wave runs outward through the sunflower, so it never sits still.
        const radius = share * spiral.r + wave * Math.sin(share * 16 - (time - start) * 0.0018) * spacing * 1.4;
        const angle = k * GOLDEN + spin;
        let x = spiral.x + Math.cos(angle) * radius + nudge[i * 2] * spacing * 0.3;
        let y = spiral.y + Math.sin(angle) * radius + nudge[i * 2 + 1] * spacing * 0.3;
        if (intro < 1) {
          const t = easeOut(clamp((intro - (k / n) * 0.45) / 0.55));
          const sx = fall[i * 2] * w, sy = -20 - fall[i * 2 + 1] * h * 0.9;
          const swirl = Math.sin(t * Math.PI) * bend[i] * 0.6;
          const dx = x - sx, dy = y - sy;
          x = sx + dx * t - dy * swirl;
          y = sy + dy * t + dx * swirl;
        }
        layouts[0][i * 2] = x;
        layouts[0][i * 2 + 1] = y;
      }

      ctx.clearRect(0, 0, w, h);
      const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      const dot = w < 600 ? 0.8 : 1.15;
      const a = layouts[from], b = layouts[from + 1];
      byType.forEach((ids, c) => {
        ctx.fillStyle = COLORS[theme][c];
        ctx.beginPath();
        for (const i of ids) {
          const t = ease(clamp((local - delay[i]) / 0.65));
          const ax = a[i * 2], ay = a[i * 2 + 1];
          const dx = b[i * 2] - ax, dy = b[i * 2 + 1] - ay;
          // Each dot swings along its own curve rather than a straight line.
          const swirl = Math.sin(t * Math.PI) * bend[i];
          let x = ax + dx * t - dy * swirl;
          let y = ay + dy * t + dx * swirl;
          const mx = x - mouse.x, my = y - mouse.y, d2 = mx * mx + my * my;
          if (shown < 2.5 && d2 < 6400) {
            const d = Math.sqrt(d2) || 1;
            const push = (1 - d / 80) * 26;
            x += (mx / d) * push; y += (my / d) * push;
          }
          const r = dot * size[i];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
        ctx.fill();
      });

      const hovered = shown > 2.8 ? circles.find((c) => Math.hypot(c.x - mouse.x, c.y - mouse.y) <= c.r) : undefined;
      if (hovered) {
        ctx.strokeStyle = theme === "dark" ? "#fff" : "#1a1446"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(hovered.x, hovered.y, hovered.r + 3, 0, Math.PI * 2); ctx.stroke();
      }
      if (tip.current) {
        tip.current.style.opacity = hovered ? "1" : "0";
        if (hovered) {
          tip.current.style.transform = `translate(${Math.min(mouse.x + 14, w - 230)}px, ${mouse.y + 14}px)`;
          tip.current.textContent = `${hovered.name}: ${hovered.count.toLocaleString("en-IN")} fund options`;
        }
      }

      copy.current.forEach((node, i) => {
        if (!node) return;
        const opacity = clamp(1 - Math.abs(raw - i) * 2.2 + 0.1);
        node.style.opacity = String(opacity);
        node.style.transform = still ? "none" : `translateY(${(i - raw) * 60}px)`;
        node.style.pointerEvents = opacity > 0.5 ? "auto" : "none";
        node.inert = opacity < 0.5;
      });
      labelLayers.current.forEach((layer, i) => {
        if (layer) layer.style.opacity = String(clamp(1 - Math.abs(shown - (i + 1)) * 3));
      });
      ticks.current.forEach((tick, i) => {
        if (tick) tick.style.transform = `scaleX(${clamp(raw - i + 1)})`;
      });

      if (visible) frame = requestAnimationFrame(draw);
    };

    const move = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      mouse.x = e.clientX - box.left; mouse.y = e.clientY - box.top;
    };
    const leave = () => { mouse.x = mouse.y = -999; };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(draw);
    });

    resize();
    observer.observe(section.current!);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move);
    document.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
    };
  }, [stats]);

  const total = stats.total.toLocaleString("en-IN");
  const steps = [
    { title: "", text: "Each dot is a real fund option from India's official price list. Scroll to sort them." },
    { title: "Sorted by what they buy", text: "Shares, loans to companies and governments, or a mix. The colour of each dot stays with it." },
    { title: "Many funds are sold twice", text: "A Regular plan pays a distributor out of your money. The Direct plan of the same fund does not." },
    { title: `${stats.amcs.length} companies run all of it`, text: "Each circle is one fund house, sized by how many options it sells. Point at any circle to see its name." },
  ];
  const words = "ways to invest. Here is every one.".split(" ");

  return (
    <section ref={section} className="relative h-[460vh] bg-band text-onband">
      <div className="sticky top-[var(--nav)] h-[calc(100svh-var(--nav))] overflow-hidden">
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" role="img" aria-label={`${total} dots, one for each mutual fund option`} />
        {[0, 1, 2].map((i) => (
          <div key={i} ref={(node) => { labelLayers.current[i] = node; }} aria-hidden className="pointer-events-none absolute inset-0 opacity-0" />
        ))}
        <div ref={tip} className="pointer-events-none absolute left-0 top-0 w-max max-w-56 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-canvas opacity-0" />
        <div className="pointer-events-none relative mx-auto h-full max-w-7xl px-5 md:px-8">
          {steps.map((step, i) => (
            <div key={i} ref={(node) => { copy.current[i] = node; }}
              className={`absolute left-5 right-5 top-8 md:left-8 lg:right-auto lg:top-1/2 lg:-mt-48 lg:w-[38vw] lg:max-w-[30rem] ${i ? "opacity-0" : ""}`}>
              {i === 0 ? (
                <h1 className="text-[2.6rem] font-bold leading-[.98] md:text-6xl xl:text-7xl">
                  <span className="sr-only">{total} ways to invest. Here is every one.</span>
                  <span aria-hidden>
                    <span className="word-mask"><span className="word relative tabular-nums [animation-delay:.15s]">
                      <span className="invisible">{total}</span>
                      <span ref={counter} className="absolute inset-0 text-right">0</span>
                    </span></span>
                    {words.map((word, j) => (
                      <span key={j}> <span className="word-mask"><span className="word" style={{ animationDelay: `${0.25 + j * 0.07}s` }}>{word}</span></span></span>
                    ))}
                  </span>
                </h1>
              ) : (
                <h2 className="text-4xl font-bold leading-[.98] md:text-5xl xl:text-6xl">{step.title}</h2>
              )}
              <p className={`mt-5 max-w-md text-base text-onband/70 md:text-lg ${i === 0 ? "rise [animation-delay:.8s]" : ""}`}>{step.text}</p>
              {i === 0 && (
                <div className="rise mt-7 flex flex-wrap gap-3 [animation-delay:.95s]">
                  <Link href="/funds" className="btn bg-marigold text-night hover:bg-surface hover:text-ink">Search funds</Link>
                  <Link href="/gold" className="btn border border-onband/30 hover:bg-onband/10">Today&apos;s gold rate</Link>
                </div>
              )}
            </div>
          ))}
          <div aria-hidden className="absolute bottom-6 left-5 flex gap-1.5 md:left-8">
            {steps.map((_, i) => (
              <span key={i} className="h-1 w-8 overflow-hidden rounded-full bg-onband/20">
                <span ref={(node) => { ticks.current[i] = node; }} className="block h-full origin-left scale-x-0 bg-onband" />
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
