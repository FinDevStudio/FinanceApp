"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { clamp, reducedMotion, useFrame } from "../_lib/motion";
import s from "./pop.module.css";

type Part = { x: number; y: number; px: number; py: number; r: number };
type Body = { el: HTMLElement; parts: Part[]; w: number; h: number; spin: number; letter?: { x: number; y: number } };

type Toy = { kind: "coin" | "chip" | "ticket"; text: string; tone: string };
const TOYS: Toy[] = [
  { kind: "coin", text: "₹", tone: "gold" }, { kind: "chip", text: "Index funds", tone: "cyan" },
  { kind: "coin", text: "24K", tone: "gold" }, { kind: "ticket", text: "IPO opens", tone: "lime" },
  { kind: "chip", text: "ELSS", tone: "magenta" }, { kind: "coin", text: "₹", tone: "gold" },
  { kind: "chip", text: "Gold ETF", tone: "marigold" }, { kind: "ticket", text: "Last day", tone: "magenta" },
  { kind: "coin", text: "22K", tone: "gold" }, { kind: "chip", text: "Small cap", tone: "ink" },
  { kind: "chip", text: "Liquid", tone: "paper" }, { kind: "coin", text: "₹", tone: "gold" },
  { kind: "chip", text: "Flexi cap", tone: "lime" }, { kind: "ticket", text: "Alert sent", tone: "cyan" },
  { kind: "coin", text: "₹", tone: "gold" }, { kind: "coin", text: "▲", tone: "gold" },
];
const WORDS = ["Stop", "checking.", "Get", "told."];

/** Coins and tags that fall, pile up and can be thrown. The headline can be knocked down too. */
export function Playground() {
  const room = useRef<HTMLElement>(null);
  const toys = useRef<(HTMLDivElement | null)[]>([]);
  const letters = useRef<(HTMLSpanElement | null)[]>([]);
  const world = useRef({ bodies: [] as Body[], held: null as null | { part: Part; x: number; y: number }, built: 0 });
  const [shaken, setShaken] = useState(false);

  /** A pill is a short chain of circles, so it can tip and roll like a rigid thing. */
  function makeBody(el: HTMLElement, cx: number, cy: number): Body {
    const w = el.offsetWidth, h = el.offsetHeight, r = h / 2;
    const count = w > h * 1.3 ? Math.max(2, Math.round(w / h)) : 1;
    const parts = Array.from({ length: count }, (_, i) => {
      const x = cx + (count === 1 ? 0 : -w / 2 + r + (i * (w - h)) / (count - 1));
      return { x, y: cy, px: x - (Math.random() - 0.5) * 3, py: cy, r: count === 1 ? Math.min(w, h) / 2 : r };
    });
    return { el, parts, w, h, spin: 0 };
  }

  useEffect(() => {
    const box = room.current!;
    const w = world.current;
    const width = box.clientWidth, height = box.clientHeight;
    const few = width < 700 ? 9 : TOYS.length;
    w.bodies = toys.current.slice(0, few).flatMap((el, i) => {
      if (!el) return [];
      const x = ((i * 0.618) % 1) * (width - 220) + 110;
      const body = makeBody(el, x, reducedMotion() ? height - 60 - (i % 3) * 70 : -80 - i * 90);
      el.style.visibility = "visible";
      return [body];
    });
    return () => { w.bodies = []; };
  }, []);

  useFrame((_time, dt) => {
    const box = room.current, w = world.current;
    if (!box || box.getBoundingClientRect().bottom < 0) return;
    const width = box.clientWidth, floor = box.clientHeight - 54;
    const steps = 2, h = Math.max(dt, 1 / 120) / steps;
    const parts = w.bodies.flatMap((b, i) => b.parts.map((p) => ({ p, i })));

    for (let step = 0; step < steps; step++) {
      for (const { p } of parts) {
        if (w.held?.part === p) { p.px = p.x; p.py = p.y; p.x = w.held.x; p.y = w.held.y; continue; }
        // Capped, so a hard throw stays on screen.
        const vx = clamp((p.x - p.px) * 0.995, -14, 14), vy = clamp((p.y - p.py) * 0.995, -13, 14);
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + 2400 * h * h;
      }
      for (let pass = 0; pass < 4; pass++) {
        for (const body of w.bodies) {
          const n = body.parts.length;
          if (n < 2) continue;
          const gap = (body.w - body.h) / (n - 1);
          for (let a = 0; a < n - 1; a++) for (let b = a + 1; b < n; b++) {
            const p = body.parts[a], q = body.parts[b];
            const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
            const push = ((d - gap * (b - a)) / d) * 0.5;
            p.x += dx * push; p.y += dy * push; q.x -= dx * push; q.y -= dy * push;
          }
        }
        for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
          const A = parts[a], B = parts[b];
          if (A.i === B.i) continue;
          const dx = B.p.x - A.p.x, dy = B.p.y - A.p.y, min = A.p.r + B.p.r;
          if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d >= min) continue;
          const push = ((min - d) / d) * 0.42;
          A.p.x -= dx * push; A.p.y -= dy * push; B.p.x += dx * push; B.p.y += dy * push;
        }
        for (const { p } of parts) {
          if (p.y > floor - p.r) { p.y = floor - p.r; p.px += (p.x - p.px) * 0.12; }
          if (p.x < p.r) { p.x = p.r; p.px = p.x + (p.x - p.px) * 0.4; }
          if (p.x > width - p.r) { p.x = width - p.r; p.px = p.x + (p.x - p.px) * 0.4; }
        }
      }
    }

    for (const body of w.bodies) {
      const first = body.parts[0], last = body.parts[body.parts.length - 1];
      const cx = body.parts.reduce((sum, p) => sum + p.x, 0) / body.parts.length;
      const cy = body.parts.reduce((sum, p) => sum + p.y, 0) / body.parts.length;
      if (body.parts.length === 1) body.spin += (first.x - first.px) / first.r;
      const angle = body.parts.length === 1 ? body.spin : Math.atan2(last.y - first.y, last.x - first.x);
      const x = body.letter ? cx - body.letter.x : cx - body.w / 2;
      const y = body.letter ? cy - body.letter.y : cy - body.h / 2;
      body.el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${angle}rad)`;
    }
  });

  const local = (e: React.PointerEvent) => {
    const box = room.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  function grab(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("a, button")) return;
    const at = local(e);
    let best: Part | null = null, near = 60;
    for (const body of world.current.bodies) for (const p of body.parts) {
      const d = Math.hypot(p.x - at.x, p.y - at.y) - p.r;
      if (d < near) { near = d; best = p; }
    }
    if (best) {
      world.current.held = { part: best, ...at };
      room.current!.setPointerCapture(e.pointerId);
    } else {
      // A click on empty space blows everything nearby away.
      for (const body of world.current.bodies) for (const p of body.parts) {
        const dx = p.x - at.x, dy = p.y - at.y, d = Math.hypot(dx, dy) || 1;
        if (d < 320) { const kick = (1 - d / 320) * 26; p.px -= (dx / d) * kick; p.py -= (dy / d) * kick - kick * 0.5; }
      }
    }
  }

  function shake() {
    const w = world.current;
    if (shaken) {
      for (const body of w.bodies.filter((b) => b.letter)) {
        body.el.style.transition = "transform .8s cubic-bezier(.2,1.4,.4,1)";
        body.el.style.transform = "";
      }
      w.bodies = w.bodies.filter((b) => !b.letter);
    } else {
      const box = room.current!.getBoundingClientRect();
      const fallen = letters.current.flatMap((el) => {
        if (!el) return [];
        el.style.transition = "none";
        const r = el.getBoundingClientRect();
        const centre = { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
        const radius = Math.min(r.width, r.height * 0.6) / 2;
        const part = { ...centre, px: centre.x - (Math.random() - 0.5) * 14, py: centre.y + Math.random() * 12, r: Math.max(10, radius) };
        return [{ el, parts: [part], w: r.width, h: r.height, spin: 0, letter: centre }];
      });
      w.bodies.push(...fallen);
      for (const body of w.bodies) for (const p of body.parts) p.py += 14 + Math.random() * 10;
    }
    setShaken(!shaken);
  }

  let n = 0;
  return (
    <section ref={room} className={s.room}
      onPointerDown={grab}
      onPointerMove={(e) => { const held = world.current.held; if (held) Object.assign(held, local(e)); }}
      onPointerUp={() => { world.current.held = null; }}
      onPointerCancel={() => { world.current.held = null; }}>
      <h1 className={s.shout} aria-label={WORDS.join(" ")}>
        {WORDS.map((word) => (
          <span key={word} className={s.word} aria-hidden>
            {[...word].map((c) => {
              const i = n++;
              return <span key={i} ref={(el) => { letters.current[i] = el; }} className={s.letter}><span style={{ animationDelay: `${i * 35}ms` }}>{c}</span></span>;
            })}
          </span>
        ))}
      </h1>
      <p className={s.sub}>Alerts for mutual funds and gold, and IPO dates, in one place.</p>
      <div className={s.heroActions}>
        <Link href="/alerts" className={s.primary}>Set an alert</Link>
        <button className={s.secondary} onClick={shake}>{shaken ? "Put it back" : "Shake it"}</button>
      </div>
      <p className={s.hint}>Grab anything and throw it. Click empty space for a blast.</p>
      {TOYS.map((toy, i) => (
        <div key={i} ref={(el) => { toys.current[i] = el; }} className={`${s.toy} ${s[toy.kind]} ${s[toy.tone]}`} aria-hidden>{toy.text}</div>
      ))}
    </section>
  );
}
