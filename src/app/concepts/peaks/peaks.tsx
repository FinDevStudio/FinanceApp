"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { day, money } from "@/lib/format";
import type { ConceptData, Series } from "../_lib/data";
import { ease, progressOf, reducedMotion, useFrame, useReveal } from "../_lib/motion";
import { Switcher } from "../_lib/switcher";
import { Flight } from "./flight";
import s from "./peaks.module.css";

const W = 1000, H = 440, PAD = 24;

/** Click the chart to set a line, then watch real history replay until it is crossed. */
function Replay({ item }: { item: Series }) {
  const lo = Math.min(...item.values), hi = Math.max(...item.values);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo || 1)) * (H - PAD * 2);
  const x = (i: number) => (i / (item.values.length - 1)) * W;
  const [target, setTarget] = useState<number | null>(null);
  const [upto, setUpto] = useState(item.values.length - 1);
  const run = useRef(0);

  const start = item.values[0];
  const above = target !== null && target > start;
  const hit = target === null ? -1 : item.values.findIndex((v) => (above ? v >= target : v <= target));
  const crossed = hit >= 0 && upto >= hit;

  useEffect(() => () => cancelAnimationFrame(run.current), []);

  function replay(value: number) {
    cancelAnimationFrame(run.current);
    setTarget(value);
    if (reducedMotion()) return setUpto(item.values.length - 1);
    const from = performance.now();
    const step = (now: number) => {
      const n = Math.min(item.values.length - 1, Math.floor(ease((now - from) / 3200) * item.values.length));
      setUpto(n);
      if (n < item.values.length - 1) run.current = requestAnimationFrame(step);
    };
    setUpto(0);
    run.current = requestAnimationFrame(step);
  }

  const path = item.values.slice(0, upto + 1).map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");

  return (
    <div>
      <div className={s.chart}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Price history of ${item.name}. Click to set a target price.`}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const at = ((e.clientY - box.top) / box.height) * H;
            replay(lo + ((H - PAD - at) / (H - PAD * 2)) * (hi - lo));
          }}>
          <path d={`${path}L${x(upto)} ${H}L0 ${H}Z`} className={s.area} />
          <path d={path} className={s.stroke} vectorEffect="non-scaling-stroke" />
          {target !== null && <line x1="0" x2={W} y1={y(target)} y2={y(target)} className={s.target} vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className={s.head} style={{ left: `${(x(upto) / W) * 100}%`, top: `${(y(item.values[upto]) / H) * 100}%` }} />
        {crossed && (
          <span key={target} className={s.flag} style={{ left: `${(x(hit) / W) * 100}%`, top: `${(y(item.values[hit]) / H) * 100}%` }} />
        )}
        {target !== null && <span className={s.targetLabel} style={{ top: `${(y(target) / H) * 100}%` }}>{money(target)}</span>}
      </div>
      <div className={s.verdict} role="status">
        {target === null ? (
          <p>Click anywhere on the chart to set your price.</p>
        ) : crossed ? (
          <p key={target} className={s.toast}><strong>You would have had an email on {day(item.dates[hit])}.</strong> The price {above ? "rose to" : "fell to"} {money(item.values[hit])}.</p>
        ) : hit < 0 && upto === item.values.length - 1 ? (
          <p>It never got there in these three years. Try another height.</p>
        ) : (
          <p>Replaying {day(item.dates[upto])}…</p>
        )}
      </div>
    </div>
  );
}

function GoldBoard({ gold }: { gold: NonNullable<ConceptData["gold"]> }) {
  const [karat, setKarat] = useState<22 | 24>(24);
  const text = money(karat === 24 ? gold.price24 : gold.price22);
  return (
    <button className={s.board} onClick={() => setKarat(karat === 24 ? 22 : 24)}>
      <span className={s.boardLabel}>{karat} carat gold, one gram</span>
      <span className={s.flaps} aria-label={text}>
        {[...text].map((c, i) => (
          <span key={`${karat}-${i}`} className={/\d/.test(c) ? s.flap : s.mark} style={{ animationDelay: `${i * 55}ms` }} aria-hidden>{c}</span>
        ))}
      </span>
      <span className={s.boardHint}>Tap to flip to {karat === 24 ? 22 : 24} carat</span>
    </button>
  );
}

const stops = [
  ["Opens", "Price band, lot size and the smallest amount you can apply with."],
  ["Closes", "A countdown to the last day to apply."],
  ["Bids", "How many times over the issue has been asked for."],
  ["Allotment", "The day you find out whether you got shares."],
  ["Listing", "The first day the shares trade on the exchange."],
];

/** Vertical scroll drives a sideways journey through the life of an IPO. */
function Trail() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  useFrame(() => {
    const el = section.current, row = track.current;
    if (!el || !row) return;
    const p = progressOf(el);
    row.style.transform = `translate3d(${-p * Math.max(0, row.scrollWidth - window.innerWidth)}px, 0, 0)`;
    if (line.current) line.current.style.transform = `scaleX(${0.08 + p * 0.92})`;
  });
  return (
    <section ref={section} className={s.trail}>
      <div className={s.trailStage}>
        <h2>Follow an IPO from open to listing</h2>
        <div ref={track} className={s.track}>
          <span ref={line} className={s.rope} />
          {stops.map(([name, text]) => (
            <article key={name}>
              <i />
              <h3>{name}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <Link href="/ipo" className={s.pill}>See open and upcoming IPOs</Link>
      </div>
    </section>
  );
}

export function Peaks({ data }: { data: ConceptData }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [replayAt, setReplayAt] = useState(0);
  const ref = useReveal<HTMLElement>();
  const choices = data.series.slice(0, 5);
  const picked = selected ?? replayAt;
  const item = data.series[picked];

  return (
    <main ref={ref} className={s.page}>
      <header className={s.top}>
        <Link href="/concepts" className={s.brand}>fundscope</Link>
        <div>
          <Link href="/funds">Funds</Link>
          <Link href="/gold">Gold</Link>
          <Link href="/ipo">IPOs</Link>
          <Link href="/login" className={s.signin}>Sign in</Link>
        </div>
      </header>

      {data.series.length > 7 ? (
        <Flight series={data.series} selected={selected} onSelect={setSelected} />
      ) : (
        <section className={s.empty}><h1>Your money has a shape</h1><p>Price history is not loaded yet. Run the backfill job, then reload.</p></section>
      )}

      {item && (
        <section className={s.replay}>
          <div data-reveal>
            <h2>Name your price. We’ll replay history.</h2>
            <div className={s.chips}>
              {(selected !== null && selected >= choices.length ? [...choices, data.series[selected]] : choices).map((c) => {
                const i = data.series.indexOf(c);
                return <button key={c.code} aria-pressed={i === picked} onClick={() => { setSelected(null); setReplayAt(i); }}>{c.name}</button>;
              })}
            </div>
            <Replay key={item.code} item={item} />
          </div>
        </section>
      )}

      {data.gold && (
        <section className={s.gold}>
          <div data-reveal>
            <h2>Gold, read five times a day</h2>
            <GoldBoard gold={data.gold} />
            <p>Worked out from the world price plus import duty. GST and making charges are not included.</p>
          </div>
        </section>
      )}

      <Trail />

      <section className={s.dawn}>
        <div className={s.sun} />
        <div data-reveal>
          <h2>{data.fundCount ? `${data.fundCount.toLocaleString("en-IN")} funds.` : "Every fund."} One email when it matters.</h2>
          <Link href="/alerts" className={s.big}>Set your first alert</Link>
          <p className={s.legal}>Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</p>
        </div>
      </section>

      <Switcher current="peaks" />
    </main>
  );
}
