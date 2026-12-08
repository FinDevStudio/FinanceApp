"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import type { ConceptData } from "../_lib/data";
import { clamp, ease, lerp, reducedMotion, useFrame, useReveal } from "../_lib/motion";
import { Switcher } from "../_lib/switcher";
import { FRAGMENT, VERTEX } from "./shader";
import s from "./molten.module.css";

type Pose = { x: number; y: number; scale: number; coin: number; swarm: number; spin: number; tilt: number };

const TAU = Math.PI * 2;
// One pose per screen of the page. The gold moves between them as you scroll.
const WIDE: Pose[] = [
  { x: 1.4, y: 0.05, scale: 0.96, coin: 0, swarm: 0, spin: 0, tilt: 0 },
  { x: -1.15, y: 0, scale: 1.08, coin: 1, swarm: 0, spin: 0.42, tilt: -0.16 },
  { x: 1.25, y: 0.02, scale: 0.98, coin: 1, swarm: 0, spin: TAU - 0.42, tilt: 0.2 },
  { x: 0, y: 0, scale: 1.12, coin: 0, swarm: 1, spin: TAU, tilt: 0 },
  { x: 0, y: 0.62, scale: 0.7, coin: 1, swarm: 0, spin: TAU * 2, tilt: 0 },
];
const NARROW: Pose[] = WIDE.map((p, i) => ({ ...p, x: 0, y: i === 3 ? 0 : 0.72, scale: i === 3 ? 0.52 : 0.5 }));

const TINT = { 24: [1.0, 0.71, 0.24], 22: [0.97, 0.62, 0.37] } as const;

type Splash = { x: number; y: number; at: number };

function Gold({ karat, ring }: { karat: 22 | 24; ring: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ ctx: WebGLRenderingContext; uniform: (n: string) => WebGLUniformLocation | null } | null>(null);
  const state = useRef({ pose: { ...WIDE[0] }, tint: [...TINT[24]] as number[], pointer: { x: 0, y: 0, on: 0, want: 0 }, splash: { x: 0, y: 0, at: -99 } as Splash, quality: 0.62, slow: 0, ready: false });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("webgl", { antialias: false, powerPreference: "high-performance" });
    if (!ctx) return setFailed(true);
    const compile = (type: number, source: string) => {
      const shader = ctx.createShader(type)!;
      ctx.shaderSource(shader, source);
      ctx.compileShader(shader);
      if (!ctx.getShaderParameter(shader, ctx.COMPILE_STATUS)) console.error(ctx.getShaderInfoLog(shader));
      return shader;
    };
    const program = ctx.createProgram()!;
    ctx.attachShader(program, compile(ctx.VERTEX_SHADER, VERTEX));
    ctx.attachShader(program, compile(ctx.FRAGMENT_SHADER, FRAGMENT));
    ctx.linkProgram(program);
    if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) return setFailed(true);
    ctx.useProgram(program);
    ctx.bindBuffer(ctx.ARRAY_BUFFER, ctx.createBuffer());
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    const a = ctx.getAttribLocation(program, "a");
    ctx.enableVertexAttribArray(a);
    ctx.vertexAttribPointer(a, 2, ctx.FLOAT, false, 0, 0);
    const cache = new Map<string, WebGLUniformLocation | null>();
    gl.current = { ctx, uniform: (n) => { if (!cache.has(n)) cache.set(n, ctx.getUniformLocation(program, n)); return cache.get(n)!; } };

    // Screen position to the flat plane the gold sits on.
    const toWorld = (e: PointerEvent) => ({ x: ((e.clientX - innerWidth / 2) / innerHeight) * (5 / 1.6), y: (-(e.clientY - innerHeight / 2) / innerHeight) * (5 / 1.6) });
    const move = (e: PointerEvent) => { const p = toWorld(e); Object.assign(state.current.pointer, p, { want: e.pointerType === "mouse" ? 1 : 0 }); };
    const down = (e: PointerEvent) => { state.current.splash = { ...toWorld(e), at: performance.now() / 1000 }; };
    const leave = () => { state.current.pointer.want = 0; };
    addEventListener("pointermove", move);
    addEventListener("pointerdown", down);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerdown", down);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  useEffect(() => {
    if (ring) state.current.splash = { x: state.current.pose.x + 0.3, y: state.current.pose.y + 0.2, at: performance.now() / 1000 };
  }, [ring]);

  useFrame((time, dt) => {
    const g = gl.current, el = canvas.current, st = state.current;
    if (!g || !el) return;
    const still = reducedMotion();

    // Drop the resolution on slower machines.
    st.slow = dt > 0.026 ? st.slow + 1 : Math.max(0, st.slow - 1);
    if (st.slow > 30 && st.quality > 0.36) { st.quality -= 0.08; st.slow = 0; }
    const ratio = Math.min(devicePixelRatio, 2) * st.quality;
    const w = Math.round(el.clientWidth * ratio), h = Math.round(el.clientHeight * ratio);
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; g.ctx.viewport(0, 0, w, h); }

    const poses = el.clientWidth / el.clientHeight > 1.05 ? WIDE : NARROW;
    const at = clamp(scrollY / innerHeight, 0, poses.length - 1);
    const i = Math.min(poses.length - 2, Math.floor(at));
    const t = ease((at - i - 0.12) / 0.76);
    const follow = still || !st.ready ? 1 : 1 - Math.exp(-dt * 7);
    st.ready = true;
    for (const key of Object.keys(st.pose) as (keyof Pose)[]) st.pose[key] = lerp(st.pose[key], lerp(poses[i][key], poses[i + 1][key], t), follow);
    TINT[karat].forEach((v, n) => { st.tint[n] = lerp(st.tint[n], v, follow * 0.6); });
    st.pointer.on = lerp(st.pointer.on, st.pointer.want * clamp(1 - st.pose.coin * 1.6), 0.12);

    const { pose, pointer, splash } = st;
    const u = g.uniform, ctx = g.ctx;
    const clock = still ? 3 : time % 600;
    ctx.uniform2f(u("uRes"), w, h);
    ctx.uniform1f(u("uTime"), clock);
    ctx.uniform3f(u("uCenter"), pose.x, pose.y + (still ? 0 : Math.sin(time * 0.9) * 0.035), 0);
    ctx.uniform1f(u("uScale"), pose.scale);
    ctx.uniform1f(u("uCoin"), pose.coin);
    ctx.uniform1f(u("uSwarm"), pose.swarm);
    ctx.uniform1f(u("uSpin"), pose.spin + (still ? 0 : Math.sin(time * 0.55) * 0.16 * pose.coin) + pointer.x * 0.07 * pose.coin);
    ctx.uniform1f(u("uTilt"), pose.tilt - pointer.y * 0.07 * pose.coin);
    ctx.uniform3f(u("uPointer"), pointer.x, pointer.y, 0.35);
    ctx.uniform1f(u("uPointerOn"), still ? 0 : pointer.on);
    ctx.uniform3f(u("uTint"), st.tint[0], st.tint[1], st.tint[2]);
    ctx.uniform4f(u("uRipple"), splash.x, splash.y, 0.2, still ? 99 : time - splash.at);
    ctx.drawArrays(ctx.TRIANGLES, 0, 3);
  });

  return failed ? <div className={s.fallback} /> : <canvas ref={canvas} className={s.canvas} aria-hidden />;
}

/** Digits that roll to their new value like a meter. */
function Roll({ text }: { text: string }) {
  return (
    <span className={s.roll} aria-label={text}>
      {[...text].map((c, i) => /\d/.test(c) ? (
        <span key={text.length - i} className={s.digit} aria-hidden>
          <span style={{ transform: `translateY(${-Number(c) * 10}%)`, transitionDelay: `${i * 30}ms` }}>
            {Array.from({ length: 10 }, (_, n) => <span key={n}>{n}</span>)}
          </span>
        </span>
      ) : <span key={text.length - i} aria-hidden>{c}</span>)}
    </span>
  );
}

function AlertDemo({ price, onRing }: { price: number; onRing: () => void }) {
  const top = Math.round(price / 10) * 10;
  const target = top - 300;
  const [value, setValue] = useState(top);
  const hit = value <= target;
  const was = useRef(false);
  useEffect(() => {
    if (hit && !was.current) onRing();
    was.current = hit;
  }, [hit, onRing]);

  return (
    <div className={s.demo} onPointerDown={(e) => e.stopPropagation()}>
      <p>Your line: <strong>{money(target, 0)}</strong>. Drag the price down to it.</p>
      <input type="range" min={top - 600} max={top + 200} step={10} value={value} onChange={(e) => setValue(Number(e.target.value))}
        aria-label="Pretend gold price per gram" style={{ "--line": `${((target - (top - 600)) / 800) * 100}%` } as React.CSSProperties} />
      <p className={s.demoPrice}>{money(value, 0)} <span>pretend price per gram</span></p>
      <div className={s.mail} data-on={hit || undefined} role="status">
        <span className={s.mailDot} />
        <div>
          <strong>Fundscope</strong>
          <p>24K gold is at {money(value, 0)}, below your {money(target, 0)}.</p>
        </div>
      </div>
    </div>
  );
}

function Magnet({ href, children }: { href: string; children: React.ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  return (
    <Link ref={ref} href={href} className={s.cta}
      onPointerMove={(e) => {
        const b = ref.current!.getBoundingClientRect();
        ref.current!.style.transform = `translate(${(e.clientX - b.left - b.width / 2) * 0.22}px, ${(e.clientY - b.top - b.height / 2) * 0.35}px)`;
      }}
      onPointerLeave={() => { ref.current!.style.transform = ""; }}>
      <span>{children}</span>
    </Link>
  );
}

export function Molten({ data }: { data: ConceptData }) {
  const [karat, setKarat] = useState<22 | 24>(24);
  const [ring, setRing] = useState(0);
  const ref = useReveal<HTMLElement>();
  const price = data.gold ? (karat === 24 ? data.gold.price24 : data.gold.price22) : null;

  return (
    <main ref={ref} className={s.page}>
      <Gold karat={karat} ring={ring} />

      <header className={s.top}>
        <Link href="/concepts" className={s.brand}>fundscope</Link>
        <div>
          <Link href="/funds">Funds</Link>
          <Link href="/gold">Gold</Link>
          <Link href="/ipo">IPOs</Link>
          <Link href="/login" className={s.signin}>Sign in</Link>
        </div>
      </header>

      <section className={`${s.screen} ${s.left}`}>
        <h1 className={s.hero}>
          {["Gold moves.", "You’ll know."].map((line, i) => (
            <span key={line} className={s.line}><span style={{ animationDelay: `${0.15 + i * 0.14}s` }}>{line}</span></span>
          ))}
        </h1>
        <p className={s.lead}>Fundscope watches gold, mutual funds and IPOs, and emails you when your number is hit.</p>
        <div className={s.actions}>
          <Magnet href="/alerts">Set an alert</Magnet>
          <span className={s.hint}>Move your mouse. Click the gold.</span>
        </div>
      </section>

      <section className={`${s.screen} ${s.right}`}>
        <div data-reveal>
          <h2>What a gram costs today</h2>
          <p className={s.price}>{price ? <Roll text={money(price)} /> : "Not available"}</p>
          <div className={s.toggle} role="group" aria-label="Purity">
            {([24, 22] as const).map((k) => (
              <button key={k} aria-pressed={karat === k} onClick={() => setKarat(k)}>{k} carat</button>
            ))}
          </div>
          <p className={s.small}>Worked out from the world gold price plus import duty, five times a day. GST and making charges are not included.</p>
        </div>
      </section>

      <section className={`${s.screen} ${s.left}`}>
        <div data-reveal>
          <h2>Draw a line. Stop watching.</h2>
          {data.gold ? <AlertDemo price={data.gold.price24} onRing={() => setRing((n) => n + 1)} /> : <p className={s.lead}>Set a target and get an email when gold reaches it.</p>}
        </div>
      </section>

      <section className={`${s.screen} ${s.middle}`}>
        <div data-reveal>
          <p className={s.huge}>{data.fundCount ? data.fundCount.toLocaleString("en-IN") : "Every"}</p>
          <h2>mutual funds, one price a day</h2>
          <p className={s.small}>Charts going back years, and an email when a fund falls or climbs.</p>
          <Link href="/funds" className={s.ghost}>Find your fund</Link>
        </div>
      </section>

      <section className={`${s.screen} ${s.bottom}`}>
        <div data-reveal>
          <h2>Be told. Don’t keep checking.</h2>
          <Magnet href="/alerts">Set your first alert</Magnet>
          <p className={s.small}>Also <Link href="/ipo">IPO dates and subscription</Link> and <Link href="/gold-funds">gold funds</Link>.</p>
        </div>
        <p className={s.legal}>Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</p>
      </section>

      <Switcher current="molten" />
    </main>
  );
}
