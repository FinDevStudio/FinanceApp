"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { day, money } from "@/lib/format";
import type { ConceptData, Series } from "../_lib/data";
import { clamp, ease, lerp, progressOf, range, reducedMotion, useFrame, useReveal } from "../_lib/motion";
import { Switcher } from "../_lib/switcher";
import { type Coin, createCoins, VIEW } from "./coins";
import s from "./mint.module.css";

type Stack = { date: string; value: number };

const THEMES = [
  { key: "gold", word: "Gold", bg: "#f2ae1c", ink: "#3b2300", metal: [1, 0.74, 0.3], line: "22 and 24 carat, five readings a day." },
  { key: "funds", word: "Funds", bg: "#2445e6", ink: "#ffffff", metal: [0.84, 0.87, 0.95], line: "Every mutual fund price in India, every day." },
  { key: "ipo", word: "IPOs", bg: "#ee4b2b", ink: "#fff4e6", metal: [1, 0.62, 0.42], line: "Open, close, allotment and listing dates." },
  { key: "alerts", word: "Alerts", bg: "#6b2bb5", ink: "#fbeaff", metal: [1, 0.72, 0.78], line: "One email when your price is reached." },
] as const;

/** One chapter of the scroll story per theme except alerts, which closes the page. */
const CHAPTERS = [
  { theme: 1, title: "Watch it every day", text: "Open any fund and see its full price history. Name a price, and stop checking.", href: "/funds", link: "Find your fund" },
  { theme: 0, title: "Know today’s gram", text: "Worked out from the world price plus import duty. GST and making charges are extra.", href: "/gold", link: "See gold rates" },
  { theme: 2, title: "Never miss the last day", text: "Price band, lot size, smallest application and every date that follows.", href: "/ipo", link: "See IPOs" },
];

/** Loose coins that drift around the big one. */
const CONFETTI = Array.from({ length: 16 }, (_, i) => {
  const a = i * 2.399;
  return { x: Math.cos(a) * (0.55 + (i % 4) * 0.15), y: Math.sin(a) * (0.5 + (i % 3) * 0.22), z: (i % 5) * 2 - 5, s: 0.16 + (i % 4) * 0.07, spin: 0.4 + (i % 5) * 0.17 };
});

const percent = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;

function Loader() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGone(true), reducedMotion() ? 0 : 2100);
    return () => clearTimeout(id);
  }, []);
  if (gone) return null;
  return (
    <div className={s.loader} aria-hidden>
      <div>{THEMES.map((t, i) => <span key={t.key} style={{ background: t.bg, animationDelay: `${i * 0.12}s` }}>₹</span>)}</div>
      <p>fundscope</p>
    </div>
  );
}

function Spark({ values }: { values: number[] }) {
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i / (values.length - 1)) * 100} ${38 - ((v - lo) / (hi - lo || 1)) * 36}`).join("");
  return <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden><path d={d} vectorEffect="non-scaling-stroke" /></svg>;
}

/** Drop up to six coins into the tray. */
function Tray({ funds }: { funds: Series[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const options = [{ code: "gold", name: "Gold" }, ...funds];
  const toggle = (code: string) => setPicked((all) => (all.includes(code) ? all.filter((c) => c !== code) : all.length < 6 ? [...all, code] : all));
  return (
    <section className={s.builder}>
      <div data-reveal>
        <h2>Fill your tray</h2>
        <p>Pick up to six to watch. Then open each one to set its alert.</p>
        <ol className={s.tray}>
          {Array.from({ length: 6 }, (_, i) => {
            const item = options.find((o) => o.code === picked[i]);
            return (
              <li key={i}>
                {item ? (
                  <Link key={item.code} href={item.code === "gold" ? "/gold" : `/funds/${item.code}`} className={s.slotCoin} data-gold={item.code === "gold" || undefined}>
                    <b>₹</b><span>{item.name}</span>
                  </Link>
                ) : <em>{i + 1}</em>}
              </li>
            );
          })}
        </ol>
        <p role="status" className={s.count}>{picked.length === 6 ? "Your tray is full. Tap a pressed button to swap it out." : `${picked.length} of 6 chosen. This list is not saved yet.`}</p>
        <div className={s.options}>
          {options.map((o) => (
            <button key={o.code} aria-pressed={picked.includes(o.code)} disabled={picked.length === 6 && !picked.includes(o.code)} onClick={() => toggle(o.code)}>{o.name}</button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Mint({ data, funds, stacks, stackName }: { data: ConceptData; funds: Series[]; stacks: Stack[]; stackName: string }) {
  const [theme, setTheme] = useState(0);
  const root = useReveal<HTMLElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const coins = useRef<ReturnType<typeof createCoins>>(null);
  const hero = useRef<HTMLElement>(null);
  const chapters = useRef<(HTMLElement | null)[]>([]);
  const giant = useRef<HTMLElement>(null);
  const giantWord = useRef<HTMLParagraphElement>(null);
  const pour = useRef<HTMLElement>(null);
  const readout = useRef<HTMLParagraphElement>(null);
  const finale = useRef<HTMLElement>(null);
  const auto = useRef(true);
  const spin = useRef({ angle: 0, speed: 0, dragging: false, lastX: 0, flip: 0, px: 0, py: 0 });
  const pose = useRef<{ x: number; y: number; s: number; tip: number; r: number; g: number; b: number } | null>(null);
  const shownTheme = useRef(0);

  useEffect(() => {
    coins.current = createCoins(canvas.current!);
    return () => coins.current?.destroy();
  }, []);

  // The hero changes by itself until someone chooses.
  useEffect(() => {
    if (reducedMotion()) return;
    const id = setInterval(() => {
      if (auto.current && window.scrollY < window.innerHeight * 0.3) setTheme((t) => (t + 1) % THEMES.length);
    }, 4500);
    return () => clearInterval(id);
  }, []);

  // A new theme makes the coin do one full turn.
  useEffect(() => {
    if (shownTheme.current !== theme) spin.current.flip += Math.PI * 2;
    shownTheme.current = theme;
  }, [theme]);

  useFrame((time, dt) => {
    const el = canvas.current, page = root.current;
    if (!el || !page) return;
    const still = reducedMotion();
    const h = window.innerHeight, w = el.clientWidth;
    const halfW = (VIEW / 2) * (w / el.clientHeight);
    const narrow = w < 760;
    const middle = (node: HTMLElement | null) => {
      if (!node) return false;
      const box = node.getBoundingClientRect();
      return box.top <= h / 2 && box.bottom > h / 2;
    };

    // Where the big coin wants to be, and what colour the page is.
    const big = Math.min(2.55, halfW * 0.66);
    let at = { x: 0, y: -0.15, s: big, tip: 0.12 };
    let look: (typeof THEMES)[number] = THEMES[theme];
    let face = theme;
    let loose = 0;
    let bg: string = look.bg, ink: string = look.ink;
    if (middle(hero.current)) loose = 1;
    chapters.current.forEach((node, i) => {
      if (!middle(node)) return;
      look = THEMES[CHAPTERS[i].theme]; face = CHAPTERS[i].theme; bg = look.bg; ink = look.ink;
      const side = i % 2 ? -1 : 1;
      at = narrow ? { x: 0, y: 2, s: big * 0.62, tip: 0.2 } : { x: side * halfW * 0.46, y: 0, s: big * 0.95, tip: 0.2 };
    });
    if (middle(giant.current)) {
      look = THEMES[1]; face = 1; bg = "#f5ead7"; ink = "#d63a1f"; loose = 0.7;
      const p = progressOf(giant.current!);
      at = { x: 0, y: 0, s: big * 0.9, tip: lerp(-0.45, 0.5, p) };
      if (giantWord.current) giantWord.current.style.transform = `translate3d(${lerp(w * 0.55, -giantWord.current.scrollWidth + w * 0.45, p)}px, 0, 0)`;
    }

    const pouring = pour.current ? pour.current.getBoundingClientRect() : null;
    const inPour = Boolean(pouring && pouring.top <= h / 2 && pouring.bottom > h / 2);
    if (inPour) { bg = "#2a1608"; ink = "#ffe9c2"; at = { x: 0, y: 9, s: big * 0.4, tip: 0.5 }; }
    if (middle(finale.current)) { look = THEMES[0]; face = 0; bg = "#f2ae1c"; ink = "#3b2300"; loose = 0.6; at = { x: 0, y: narrow ? 1.8 : 2, s: big * 0.52, tip: 0.15 }; }
    page.style.setProperty("--bg", bg);
    page.style.setProperty("--ink", ink);

    const now = pose.current ?? { ...at, s: 0.01, r: look.metal[0], g: look.metal[1], b: look.metal[2] };
    const k = still ? 1 : 1 - Math.pow(0.002, dt);
    now.x = lerp(now.x, at.x, k); now.y = lerp(now.y, at.y, k); now.s = lerp(now.s, at.s, k); now.tip = lerp(now.tip, at.tip, k);
    now.r = lerp(now.r, look.metal[0], k); now.g = lerp(now.g, look.metal[1], k); now.b = lerp(now.b, look.metal[2], k);
    pose.current = now;

    const sp = spin.current;
    if (!sp.dragging) { sp.angle += sp.speed * dt; sp.speed *= Math.pow(0.15, dt); }
    const turned = sp.flip * (still ? 1 : 1 - Math.pow(0.04, dt));
    sp.angle += turned; sp.flip -= turned;
    // Rock gently, and turn further as the page scrolls.
    const rock = still ? 0 : Math.sin(time * 0.9) * 0.35;
    const scrolled = still ? 0 : (window.scrollY / h) * Math.PI * 2;

    const list: Coin[] = [];
    if (now.y < 8) {
      list.push({ x: now.x, y: now.y + (still ? 0 : Math.sin(time * 1.4) * 0.12), z: 0, rx: now.tip + sp.py * 0.15, ry: sp.angle + rock + scrolled + sp.px * 0.25, rz: -0.12, s: now.s, thick: 1.15, metal: [now.r, now.g, now.b], face });
    }
    if (loose) {
      CONFETTI.forEach((c, i) => {
        const t = still ? 0 : time;
        list.push({
          x: c.x * halfW + sp.px * c.z * 0.08, y: c.y * 4.4 + Math.sin(t * c.spin + i) * 0.3 - sp.py * c.z * 0.06, z: c.z,
          rx: t * c.spin + i, ry: t * c.spin * 0.7 + i * 2, rz: i, s: c.s * loose * (narrow ? 0.75 : 1.25), metal: [now.r, now.g, now.b], face,
        });
      });
    }

    // Coins rain into one stack for each quarter, driven by the scroll.
    if (pouring && stacks.length && pouring.top < h && pouring.bottom > 0) {
      const p = still ? 1 : range(progressOf(pour.current!), 0.02, 0.82);
      const entering = clamp(pouring.top / h);
      const spacing = (halfW * 1.84) / stacks.length;
      const radius = Math.min(spacing * 0.47, 0.42);
      const step = Math.max(0.075, radius * 0.27);
      const top = Math.max(...stacks.map((q) => q.value));
      let filled = 0;
      stacks.forEach((q, i) => {
        const x = (i - (stacks.length - 1) / 2) * spacing;
        const total = Math.max(1, Math.round((q.value / top) * (4.9 / step)));
        const grow = clamp(p * (stacks.length + 3) - i, 0, 4) / 4;
        if (grow > 0) filled = i;
        const landed = grow * (total + 5);
        for (let n = 0; n < Math.min(total, Math.ceil(landed)); n++) {
          const falling = clamp(1 - (landed - n) / 5);
          const y = -3.7 + n * step + falling * falling * 2.1 - entering * VIEW * 1.1;
          list.push({ x, y, z: 0, rx: -1.25 - falling * 2, ry: falling * 3, rz: 0, s: radius, thick: step / (radius * 0.21), metal: i === stacks.length - 1 ? [1, 0.86, 0.5] : [0.96, 0.68, 0.28], face: 0 });
        }
      });
      if (readout.current) {
        const q = stacks[filled];
        readout.current.textContent = `${day(q.date)}: ${money(q.value)}`;
      }
    }
    coins.current?.draw(list);
  });

  const choose = (i: number) => { auto.current = false; setTheme(i); };
  const current = THEMES[theme];
  const stat = [
    data.gold ? `${money(data.gold.price24, 0)} a gram today` : "Price unavailable just now",
    data.fundCount ? `${data.fundCount.toLocaleString("en-IN")} funds tracked` : "AMFI prices",
    "Mainboard and SME",
    "Above, below, drop or digest",
  ][theme];
  const ticker = [
    data.gold && `24K gold ${money(data.gold.price24, 0)}`,
    ...funds.slice(0, 6).map((f) => `${f.name} ${percent(f.change1y!)} in a year`),
  ].filter(Boolean) as string[];
  const lineup = funds.slice(0, 6);
  const gain = stacks.length ? (stacks[stacks.length - 1].value / stacks[0].value - 1) * 100 : 0;

  return (
    <main ref={root} className={s.page}
      onPointerMove={(e) => {
        const sp = spin.current;
        sp.px = e.clientX / window.innerWidth - 0.5;
        sp.py = e.clientY / window.innerHeight - 0.5;
        if (sp.dragging) { const moved = (e.clientX - sp.lastX) * 0.012; sp.angle += moved; sp.speed = moved * 55; sp.lastX = e.clientX; }
      }}
      onPointerUp={() => { spin.current.dragging = false; }}
      onPointerCancel={() => { spin.current.dragging = false; }}>
      <Loader />
      <canvas ref={canvas} className={s.canvas} aria-hidden />

      <header className={s.top}>
        <Link href="/concepts" className={s.brand}>fundscope</Link>
        <nav>
          <Link href="/funds">Funds</Link>
          <Link href="/gold">Gold</Link>
          <Link href="/ipo">IPOs</Link>
          <Link href="/login" className={s.signin}>Sign in</Link>
        </nav>
      </header>

      <section ref={hero} className={s.hero}
        onPointerDown={(e) => { spin.current.dragging = true; spin.current.lastX = e.clientX; }}>
        <h1 className={s.srOnly}>Fundscope: track Indian mutual funds, gold and IPOs</h1>
        <p key={current.key} className={s.word} aria-hidden>
          {[...current.word].map((c, i) => <span key={i} style={{ animationDelay: `${i * 55}ms` }}>{c}</span>)}
        </p>
        <div className={s.heroFoot} key={`${current.key}-foot`}>
          <p>{current.line}</p>
          <strong>{stat}</strong>
        </div>
        <div className={s.flavours}>
          {THEMES.map((t, i) => (
            <button key={t.key} aria-pressed={i === theme} onClick={() => choose(i)}><i style={{ background: t.bg }} />{t.word}</button>
          ))}
        </div>
      </section>

      {CHAPTERS.map((c, i) => (
        <section key={c.title} ref={(el) => { chapters.current[i] = el; }} className={s.chapter} data-side={i % 2 ? "right" : "left"}>
          <div data-reveal>
            <h2>{c.title}</h2>
            <p>{c.text}</p>
            <Link href={c.href}>{c.link}</Link>
          </div>
        </section>
      ))}

      <section ref={giant} className={s.giant}>
        <div>
          <p ref={giantWord} aria-hidden>Every price, every day</p>
          <h2>Every price, every day</h2>
        </div>
      </section>

      <div className={s.band}>
        <div>{[0, 1].map((copy) => <p key={copy} aria-hidden={copy === 1}>{ticker.map((t) => <span key={t}>{t} ✦</span>)}</p>)}</div>
      </div>

      {stacks.length > 0 && (
        <section ref={pour} className={s.pour}>
          <div>
            <h2>Five years, coin by coin</h2>
            <p>{stackName} fund. Each stack is its price at the end of a quarter, {percent(gain)} from first to last.</p>
            <p ref={readout} className={s.readout} />
            <small>Past performance does not indicate future returns.</small>
          </div>
        </section>
      )}

      {lineup.length > 0 && (
        <section className={s.lineup}>
          <div data-reveal>
            <h2>The line-up</h2>
            <p>The six with the highest one-year return among {funds.length} well-known funds. Not a recommendation.</p>
            <ul>
              {lineup.map((f, i) => (
                <li key={f.code} style={{ ["--card" as string]: ["#f2ae1c", "#2445e6", "#ee4b2b", "#6b2bb5", "#0f8a5f", "#d6246e"][i], transitionDelay: `${i * 70}ms` }}>
                  <Link href={`/funds/${f.code}`}>
                    <h3>{f.name}</h3>
                    <Spark values={f.values} />
                    <strong>{percent(f.change1y!)}</strong>
                    <span>past year</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <Tray funds={funds} />

      <section ref={finale} className={s.finale}>
        <Link href="/alerts">Set your first alert</Link>
        <p className={s.mega} aria-hidden>fundscope</p>
        <small>Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</small>
      </section>

      <Switcher current="mint" />
    </main>
  );
}
