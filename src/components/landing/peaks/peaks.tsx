"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { day, money } from "@/lib/format";
import type { LandingData, Series } from "@/lib/landing-data";
import { ease, progressOf, reducedMotion, useFrame, useReveal } from "./motion";
import { Flight } from "./flight";
import s from "./peaks.module.css";

const W = 1000, H = 440, PAD = 24;

type History = { dates: string[]; values: number[] };

/** The line draws itself in. Click the chart to set a price, then watch history replay until it is crossed. */
function Replay({ name, item }: { name: string; item: History }) {
  const lo = Math.min(...item.values), hi = Math.max(...item.values);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo || 1)) * (H - PAD * 2);
  const x = (i: number) => (i / (item.values.length - 1)) * W;
  const [target, setTarget] = useState<number | null>(null);
  const [upto, setUpto] = useState(0);
  const [look, setLook] = useState<number | null>(null);
  const run = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  const last = item.values.length - 1;
  const start = item.values[0];
  const above = target !== null && target > start;
  const hit = target === null ? -1 : item.values.findIndex((v) => (above ? v >= target : v <= target));
  const crossed = hit >= 0 && upto >= hit;
  const change = (item.values[last] / start - 1) * 100;

  function draw(duration: number) {
    cancelAnimationFrame(run.current);
    if (reducedMotion()) return setUpto(last);
    const from = performance.now();
    const step = (now: number) => {
      const n = Math.max(0, Math.min(last, Math.floor(ease((now - from) / duration) * item.values.length)));
      setUpto(n);
      if (n < last) run.current = requestAnimationFrame(step);
    };
    setUpto(0);
    run.current = requestAnimationFrame(step);
  }

  useEffect(() => {
    draw(1800);
    // Once the drawer has opened, bring the chart on screen.
    const scroll = setTimeout(() => root.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }), 650);
    return () => { cancelAnimationFrame(run.current); clearTimeout(scroll); };
  }, []);

  function replay(value: number) {
    setTarget(value);
    draw(3200);
  }

  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const years = Array.from({ length: 6 }, (_, i) => Math.round((i / 5) * last));
  const path = item.values.slice(0, upto + 1).map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");

  return (
    <div ref={root} className={s.result}>
      <p className={s.span}><strong>{name}</strong> {day(item.dates[0])} to {day(item.dates[last])}: {change >= 0 ? "up" : "down"} {Math.abs(change).toFixed(1)}%</p>
      <div className={s.chart}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Five year price history of ${name}. Click to set a target price.`}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const at = ((e.clientY - box.top) / box.height) * H;
            replay(lo + ((H - PAD - at) / (H - PAD * 2)) * (hi - lo));
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setLook(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
          }}
          onPointerLeave={() => setLook(null)}>
          {ticks.map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className={s.grid} vectorEffect="non-scaling-stroke" />)}
          <path d={`${path}L${x(upto)} ${H}L0 ${H}Z`} className={s.area} />
          <path d={path} className={s.stroke} vectorEffect="non-scaling-stroke" />
          {target !== null && <line x1="0" x2={W} y1={y(target)} y2={y(target)} className={s.target} vectorEffect="non-scaling-stroke" />}
          {look !== null && look <= upto && <line x1={x(look)} x2={x(look)} y1="0" y2={H} className={s.guide} vectorEffect="non-scaling-stroke" />}
        </svg>
        {ticks.map((v) => <span key={v} className={s.yTick} style={{ top: `${(y(v) / H) * 100}%` }}>{money(v, 0)}</span>)}
        {years.map((i) => <span key={i} className={s.xTick} style={{ left: `${(x(i) / W) * 100}%` }}>{new Date(`${item.dates[i]}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" })}</span>)}
        <span className={s.head} style={{ left: `${(x(upto) / W) * 100}%`, top: `${(y(item.values[upto]) / H) * 100}%` }} />
        {look !== null && look <= upto && (
          <span className={s.read} style={{ left: `${(x(look) / W) * 100}%`, top: `${(y(item.values[look]) / H) * 100}%`, transform: `translate(${look > last * 0.7 ? "-108%" : "12%"}, -120%)` }}>
            <strong>{money(item.values[look])}</strong>{day(item.dates[look])}
          </span>
        )}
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
        ) : hit < 0 && upto === last ? (
          <p>It never got there in this time. Try another height.</p>
        ) : (
          <p>Replaying {day(item.dates[upto])}…</p>
        )}
      </div>
    </div>
  );
}

/** Only the fund buttons show at first. Choosing one opens its chart underneath. */
function Picker({ funds }: { funds: Series[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Record<string, History | "failed">>({});
  const fund = funds.find((f) => f.code === shown);
  const history = shown ? loaded[shown] : undefined;

  async function choose(code: string) {
    if (code === picked) return setPicked(null);
    setPicked(code);
    // The last chart stays in place while the drawer closes.
    setShown(code);
    if (loaded[code] && loaded[code] !== "failed") return;
    setLoaded(({ [code]: _, ...rest }) => rest);
    const result: History | "failed" = await fetch(`/api/fund-history?code=${code}`)
      .then((r) => (r.ok ? r.json() : "failed"))
      .catch(() => "failed");
    setLoaded((all) => ({ ...all, [code]: result }));
  }

  return (
    <div>
      <div className={s.chips}>
        {funds.map((f) => (
          <button key={f.code} aria-pressed={f.code === picked} aria-expanded={f.code === picked} onClick={() => choose(f.code)}>{f.name}</button>
        ))}
      </div>
      <div className={s.drawer} data-open={picked !== null || undefined}>
        <div>
          {fund && (history === "failed" ? (
            <p className={s.wait} role="status">That history did not load. Close it and try again.</p>
          ) : history ? (
            <Replay key={fund.code} name={fund.name} item={history} />
          ) : (
            <p className={s.wait} role="status">Loading five years of {fund.name}…</p>
          ))}
        </div>
      </div>
    </div>
  );
}

function GoldBoard({ gold }: { gold: NonNullable<LandingData["gold"]> }) {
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

export function Peaks({ data, funds, children }: { data: LandingData; funds: Series[]; children?: React.ReactNode }) {
  const [selected, setSelected] = useState<number | null>(null);
  const ref = useReveal<HTMLElement>();

  return (
    <main ref={ref} className={s.page}>
      {funds.length ? (
        <Flight series={funds} selected={selected} onSelect={setSelected} />
      ) : (
        <section className={s.empty}><h1>Your money has a shape</h1><p>Fund prices could not be loaded just now. Reload in a minute.</p></section>
      )}

      {funds.length > 0 && (
        <section className={s.replay}>
          <div data-reveal>
            <h2>Pick a fund. Name your price.</h2>
            <Picker funds={funds} />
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

      {children}

      <section className={s.dawn}>
        <div className={s.sun} />
        <div data-reveal>
          <h2>{data.fundCount ? `${data.fundCount.toLocaleString("en-IN")} funds.` : "Every fund."} One email when it matters.</h2>
          <Link href="/alerts" className={s.big}>Set your first alert</Link>
          <p className={s.legal}>Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</p>
        </div>
      </section>

    </main>
  );
}
