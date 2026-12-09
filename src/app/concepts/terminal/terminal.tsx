"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { indiaTime, money } from "@/lib/format";
import { Switcher } from "../_lib/switcher";
import { Header, Legal } from "../_three/chrome";
import { useStage } from "../_three/stage";
import { signed, type StageData } from "../_three/types";
import { monthName, monthly, reached, type Candle, type Direction } from "./candles";
import { buildTerminal, type TerminalLive } from "./world";
import styles from "./terminal.module.css";

/** Where on the scroll each block of words is shown. */
const PANELS: [number, number][] = [[0, 0.1], [0.19, 0.55], [0.64, 0.77], [0.81, 0.92], [0.96, 1.01]];

export function Terminal({ data }: { data: StageData }) {
  const { funds, gold, ipos } = data;
  const [panel, setPanel] = useState(0);
  const [code, setCode] = useState(funds[0]?.code ?? "");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [failedCode, setFailedCode] = useState("");
  const [direction, setDirection] = useState<Direction>("below");
  const [level, setLevel] = useState(0);
  const loaded = useRef(new Map<string, Candle[]>());

  const startLevel = (list: Candle[], way: Direction) => {
    if (list.length) setLevel(Math.round(list[list.length - 1].close * (way === "above" ? 1.03 : 0.93) * 100) / 100);
  };

  useEffect(() => {
    if (!code) return;
    let stale = false;
    const use = (list: Candle[]) => {
      setCandles(list);
      startLevel(list, direction);
    };
    const known = loaded.current.get(code);
    if (known) use(known);
    else {
      setFailedCode("");
      fetch(`/concepts/peaks/history?code=${code}`)
        .then((response) => (response.ok ? response.json() : Promise.reject()))
        .then(({ dates, values }: { dates: string[]; values: number[] }) => {
          // A phone has room for three years of candles, a wide screen for five.
          const months = window.innerWidth / window.innerHeight < 0.9 ? 36 : 60;
          const list = monthly(dates, values).slice(-months);
          loaded.current.set(code, list);
          if (!stale) use(list);
        })
        .catch(() => !stale && setFailedCode(code));
    }
    return () => { stale = true; };
    // The price starts afresh for each fund, not each time the direction changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const live = useRef<TerminalLive>({ candles: [], level: 0, direction: "below", onProgress: () => {}, onLevel: () => {} });
  live.current.candles = candles;
  live.current.level = level;
  live.current.direction = direction;
  live.current.onLevel = setLevel;
  live.current.onProgress = (p) => {
    const next = PANELS.findIndex(([from, to]) => p >= from && p <= to);
    if (next !== panel) setPanel(next);
  };

  const { host, failed } = useStage({ background: 0xeef1f4, fov: 32 }, (stage) => buildTerminal(stage, data, live));

  const fund = funds.find((f) => f.code === code);
  const hits = candles.filter((c) => reached(c, level, direction));
  const lowest = candles.length ? Math.min(...candles.map((c) => c.low)) : 0;
  const highest = candles.length ? Math.max(...candles.map((c) => c.high)) : 1;
  const spread = highest - lowest;
  const years = candles.length > 40 ? "five" : "three";
  const choose = (way: Direction) => {
    setDirection(way);
    startLevel(candles, way);
  };
  const show = (i: number) => ({ className: styles.panel, "data-on": panel === i || undefined, inert: panel !== i });
  const places = level < 100 ? 2 : 0;

  return (
    <main className={styles.page}>
      <div ref={host} className={styles.stage} aria-hidden="true" />
      <div className={styles.shade} data-panel={panel} aria-hidden="true" />
      <Header light />

      <section {...show(0)}>
        <div data-ui>
          <h1>Your fund, in three dimensions.</h1>
          <p>Each block is one month of daily prices. Green ended higher than it began, red ended lower.</p>
          {fund && <p className={styles.showing}>Showing {fund.name}. {signed(fund.y5)} in five years.</p>}
        </div>
      </section>

      <section {...show(1)} className={`${styles.panel} ${styles.desk}`}>
        <div data-ui className={styles.title}>
          <h2>Drag the blue sheet to your price.</h2>
        </div>
        <div data-ui className={styles.controls}>
          <label className={styles.pick}>
            <span>Fund</span>
            <select value={code} onChange={(e) => setCode(e.target.value)}>
              {funds.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Alert when the price" className={styles.toggle}>
            {(["below", "above"] as const).map((way) => (
              <button key={way} type="button" aria-pressed={direction === way} onClick={() => choose(way)}>{way === "above" ? "Rises to" : "Falls to"}</button>
            ))}
          </div>
          <label className={styles.slider}>
            <span>{money(level, places)}</span>
            <input type="range" min={lowest - spread * 0.03} max={highest + spread * 0.1} step={spread / 400 || 1} value={level} disabled={!candles.length} onChange={(e) => setLevel(Math.round(Number(e.target.value) * 100) / 100)} aria-label="Alert price in rupees" />
          </label>
          <p className={styles.answer} aria-live="polite">
            {failedCode === code ? "Prices for this fund did not load. Pick another, or reload."
              : !candles.length ? "Loading prices."
              : hits.length ? `The price was ${direction === "above" ? "this high or higher" : "this low or lower"} in ${hits.length} of the last ${candles.length} months, most recently in ${monthName(hits[hits.length - 1].month)}.`
              : `The price has not ${direction === "above" ? "reached this" : "fallen this far"} in the last ${years} years.`}
          </p>
          <Link href={`/funds/${code}`} className={styles.cta}>Set an alert on this fund</Link>
        </div>
      </section>

      <section {...show(2)}>
        <div data-ui>
          <h2>Gold on the next screen.</h2>
          <p>{gold ? `${money(gold.price24, 0)} a gram for 24 carat, as of ${indiaTime(gold.at)}. World price plus import duty; GST and making charges are extra.` : "The gold price did not load. You can try the gold page."}</p>
          <Link href="/gold" className={styles.cta}>Set a gold alert</Link>
        </div>
      </section>

      <section {...show(3)}>
        <div data-ui>
          <h2>And IPO dates.</h2>
          <p>Opening, closing, allotment and listing dates in one place.{ipos.length ? ` Next up: ${ipos[0].name}. ${ipos[0].note}.` : ""}</p>
          <Link href="/ipo" className={styles.cta}>See IPO dates</Link>
        </div>
      </section>

      <section {...show(4)}>
        <div data-ui className={styles.end}>
          <h2>Name your price. We do the watching.</h2>
          <Link href="/funds" className={styles.cta}>Set your first alert</Link>
          <Legal />
        </div>
      </section>

      {failed && <p className={styles.failed}>This browser cannot draw the 3D chart.</p>}
      <div className={styles.track} />
      <Switcher current="terminal" />
    </main>
  );
}
