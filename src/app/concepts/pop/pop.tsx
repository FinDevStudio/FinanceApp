"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import type { ConceptData } from "../_lib/data";
import { clamp, lerp, reducedMotion, useFrame } from "../_lib/motion";
import { Switcher } from "../_lib/switcher";
import { Playground } from "./playground";
import s from "./pop.module.css";

/** Two giant lines that slide against each other and lean with scroll speed. */
function Tape() {
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const state = useRef({ x: 0, last: 0, lean: 0 });
  useFrame((_t, dt) => {
    const st = state.current;
    if (reducedMotion()) return;
    const speed = scrollY - st.last;
    st.last = scrollY;
    st.lean = lerp(st.lean, clamp(speed * 0.35, -14, 14), 0.1);
    st.x += dt * 60 + Math.abs(speed) * 0.6;
    rows.current.forEach((row, i) => {
      if (!row) return;
      const half = row.scrollWidth / 2;
      const x = st.x % half;
      row.style.transform = `translate3d(${i ? x - half : -x}px, 0, 0) skewX(${i ? st.lean : -st.lean}deg)`;
    });
  });
  const lines = ["Fund prices ✺ Gold rates ✺ IPO dates ✺ Email alerts ✺ ", "Know the dip ✺ Know the peak ✺ Know the deadline ✺ "];
  return (
    <section className={s.tape} aria-label="Fund prices, gold rates, IPO dates and email alerts">
      {lines.map((line, i) => (
        <div key={line} ref={(el) => { rows.current[i] = el; }} aria-hidden>
          <span>{line}</span><span>{line}</span>
        </div>
      ))}
    </section>
  );
}

function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  const el = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setSeen(true); }, { threshold: 0.6 });
    watch.observe(el.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!seen) return;
    const start = performance.now(), a = from.current;
    let id = 0;
    const step = (now: number) => {
      const t = reducedMotion() ? 1 : clamp((now - start) / 900);
      const next = Math.round(lerp(a, value, 1 - Math.pow(1 - t, 4)));
      from.current = next;
      setShown(next);
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, seen]);
  return <span ref={el}>{shown.toLocaleString("en-IN")}</span>;
}

function Funds({ data }: { data: ConceptData }) {
  const [type, setType] = useState<number | null>(null);
  const total = data.fundCount ?? 0;
  const value = type === null ? total : data.types[type].count;
  return (
    <div className={s.inner}>
      <h2>{total ? "Find your fund in the crowd" : "Find your fund"}</h2>
      {total > 0 && <p className={s.giant}><Count value={value} /></p>}
      <p className={s.under}>{type === null ? "funds with a price every day" : `${data.types[type].label.toLowerCase()} funds`}</p>
      <div className={s.picks}>
        <button aria-pressed={type === null} onClick={() => setType(null)}>All</button>
        {data.types.map((t, i) => <button key={t.label} aria-pressed={type === i} onClick={() => setType(i)}>{t.label}</button>)}
      </div>
      <Link href="/funds" className={s.primary}>Search funds</Link>
    </div>
  );
}

function Coin({ gold }: { gold: ConceptData["gold"] }) {
  const [turns, setTurns] = useState(0);
  const karat = turns % 2 ? 22 : 24;
  return (
    <div className={s.inner}>
      <h2>Flip the coin</h2>
      <button className={s.flipper} onClick={() => setTurns((t) => t + 1)} aria-label={`${karat} carat. Press to see ${karat === 24 ? 22 : 24} carat.`}>
        <span style={{ transform: `rotateY(${turns * 540}deg)` }}>
          <span>24K</span>
          <span>22K</span>
        </span>
      </button>
      <p className={s.rate} key={karat}>{gold ? money(karat === 24 ? gold.price24 : gold.price22) : "Rate not available"}</p>
      <p className={s.under}>{karat} carat, per gram, before GST and making charges</p>
      <Link href="/gold" className={s.primary}>See gold history</Link>
    </div>
  );
}

const samples = [
  ["24K gold fell below your price", "Time to look, if you were waiting to buy."],
  ["Your fund is down 5%", "Since you set the alert."],
  ["Your weekly update", "Here is where your fund stands."],
  ["Your target price is reached", "The line you drew has been crossed."],
];

function Phone() {
  const [list, setList] = useState<number[]>([]);
  return (
    <div className={`${s.inner} ${s.split}`}>
      <div>
        <h2>Make the phone buzz</h2>
        <p className={s.under}>Pick a target price, a percentage fall, or a regular update. We send an email.</p>
        <button className={s.primary} onClick={() => setList((l) => [l.length ? l[0] + 1 : 0, ...l].slice(0, 4))}>Send a pretend alert</button>
      </div>
      <div className={s.phone} key={list[0] ?? "idle"} data-buzz={list.length > 0 || undefined}>
        <span className={s.notch} />
        {list.length === 0 && <p className={s.quiet}>All quiet.</p>}
        {list.map((n) => (
          <div key={n} className={s.note}>
            <strong>{samples[n % samples.length][0]}</strong>
            <span>{samples[n % samples.length][1]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Ticket() {
  const [torn, setTorn] = useState(false);
  return (
    <div className={s.inner}>
      <h2>Never miss an IPO’s last day</h2>
      <button className={s.stub} data-torn={torn || undefined} onClick={() => setTorn(!torn)} aria-expanded={torn}>
        <span className={s.stubMain}>
          <strong>IPO tracker</strong>
          <span>{torn ? "Opens, closes, bids, allotment, listing. All dated." : "Tear along the line"}</span>
        </span>
        <span className={s.stubEnd}>{torn ? "✓" : "✂"}</span>
      </button>
      <Link href="/ipo" className={s.primary}>See IPOs</Link>
    </div>
  );
}

/** Press and hold to fill the button, then go to the alerts page. */
function Hold() {
  const router = useRouter();
  const [fill, setFill] = useState(0);
  const holding = useRef(false);
  const value = useRef(0);
  const gone = useRef(false);
  useFrame((_t, dt) => {
    const next = clamp(value.current + (holding.current ? dt / 1.1 : -dt * 2.5));
    if (next === value.current) return;
    value.current = next;
    setFill(next);
    if (next === 1 && !gone.current) { gone.current = true; router.push("/alerts"); }
  });
  const stop = () => { holding.current = false; };
  return (
    <button className={s.hold} style={{ "--fill": fill } as React.CSSProperties}
      onPointerDown={() => { holding.current = true; }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onClick={(e) => { if (e.detail === 0) router.push("/alerts"); }}>
      <span>{fill > 0 ? "Keep holding" : "Hold to start"}</span>
    </button>
  );
}

export function Pop({ data }: { data: ConceptData }) {
  const stack = useRef<HTMLDivElement>(null);
  // Each card shrinks back as the next one slides over it.
  useFrame(() => {
    const cards = stack.current?.children;
    if (!cards || reducedMotion()) return;
    for (let i = 0; i < cards.length - 1; i++) {
      const covered = clamp(1 - cards[i + 1].getBoundingClientRect().top / innerHeight);
      const inner = cards[i].firstElementChild as HTMLElement;
      inner.style.transform = `scale(${1 - covered * 0.12}) rotate(${(i % 2 ? 1 : -1) * covered * 3}deg)`;
      inner.style.filter = `brightness(${1 - covered * 0.45})`;
    }
  });

  return (
    <main className={s.page}>
      <header className={s.top}>
        <Link href="/concepts" className={s.brand}>fundscope</Link>
        <Link href="/login" className={s.signin}>Sign in</Link>
      </header>

      <Playground />
      <Tape />

      <div ref={stack}>
        <section className={s.sheet}><div className={s.marigold}><Funds data={data} /></div></section>
        <section className={s.sheet}><div className={s.magenta}><Coin gold={data.gold} /></div></section>
        <section className={s.sheet}><div className={s.cyan}><Phone /></div></section>
        <section className={s.sheet}><div className={s.lime}><Ticket /></div></section>
      </div>

      <section className={s.finale}>
        <h2>Your turn</h2>
        <Hold />
        <p className={s.legal}>Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</p>
      </section>

      <Switcher current="pop" />
    </main>
  );
}
