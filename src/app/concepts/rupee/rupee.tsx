"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { indiaTime, money } from "@/lib/format";
import { Switcher } from "../_lib/switcher";
import { Header, Legal } from "../_three/chrome";
import { useStage } from "../_three/stage";
import { signed, type StageData } from "../_three/types";
import { buildRupee, type RupeeLive } from "./world";
import styles from "./rupee.module.css";

/** Where on the scroll each block of words is shown. */
const PANELS: [number, number][] = [[0, 0.09], [0.23, 0.41], [0.52, 0.63], [0.72, 0.83], [0.94, 1.01]];

export function Rupee({ data }: { data: StageData }) {
  const { funds, gold, ipos } = data;
  const [panel, setPanel] = useState(0);
  const [code, setCode] = useState(funds[0]?.code ?? "");
  const [grams, setGrams] = useState(10);
  const [carat, setCarat] = useState(24);

  const live = useRef<RupeeLive>({ code, grams, onProgress: () => {} });
  live.current.code = code;
  live.current.grams = grams;
  live.current.onProgress = (p) => {
    const next = PANELS.findIndex(([from, to]) => p >= from && p <= to);
    if (next !== panel) setPanel(next);
  };

  const { host, failed } = useStage({ background: 0x04231b, fov: 35, exposure: 1, bloom: [0.22, 0.45, 0.9] }, (stage) => buildRupee(stage, data, live));

  const fund = funds.find((f) => f.code === code);
  const rate = gold ? (carat === 24 ? gold.price24 : gold.price22) : 0;
  const show = (i: number) => ({ className: styles.panel, "data-on": panel === i || undefined, inert: panel !== i });

  return (
    <main className={styles.page}>
      <div ref={host} className={styles.stage} aria-hidden="true" />
      <div className={styles.shade} data-panel={panel} aria-hidden="true" />
      <Header />

      <section {...show(0)}>
        <div data-ui>
          <h1>Every rupee, accounted for.</h1>
          <p>Mutual funds, gold and IPOs in one place, with an email when your price arrives. Scroll to stir the coins.</p>
        </div>
      </section>

      <section {...show(1)} className={`${styles.panel} ${styles.desk}`}>
        <div data-ui className={styles.title}>
          <h2>Stacked from real prices.</h2>
          <p>{fund ? "Each stack is the price at the end of one quarter. The mint stack is today's." : "Fund prices did not load. Reload the page in a minute."}</p>
        </div>
        {fund && (
          <div data-ui className={styles.controls}>
            <label className={styles.pick}>
              <span>Fund</span>
              <select value={code} onChange={(e) => setCode(e.target.value)}>
                {funds.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
              </select>
            </label>
            <dl>
              <div><dt>1 year</dt><dd data-down={fund.y1 < 0 || undefined}>{signed(fund.y1)}</dd></div>
              <div><dt>5 years</dt><dd data-down={fund.y5 < 0 || undefined}>{signed(fund.y5)}</dd></div>
            </dl>
            <Link href={`/funds/${code}`} className={styles.cta}>Set an alert</Link>
          </div>
        )}
      </section>

      <section {...show(2)}>
        <div data-ui>
          <h2>Gold, to the gram.</h2>
          {gold ? (
            <>
              <p className={styles.big}>{money(rate * grams, 0)}</p>
              <label className={styles.slider}>
                <span>{grams.toLocaleString("en-IN")} g of {carat} carat, at {money(rate, 0)} a gram</span>
                <input type="range" min={1} max={1000} value={grams} onChange={(e) => setGrams(Number(e.target.value))} aria-label="Grams of gold" />
              </label>
              <div role="group" aria-label="Gold purity" className={styles.toggle}>
                {[24, 22].map((k) => <button key={k} type="button" aria-pressed={carat === k} onClick={() => setCarat(k)}>{k} carat</button>)}
              </div>
              <small>As of {indiaTime(gold.at)}. World price plus import duty. GST and making charges are extra.</small>
            </>
          ) : <p>The gold price did not load. You can try the gold page.</p>}
          <Link href="/gold" className={styles.cta}>Set a gold alert</Link>
        </div>
      </section>

      <section {...show(3)}>
        <div data-ui>
          <h2>Hear the bell.</h2>
          {ipos.length ? (
            <ul className={styles.list}>
              {ipos.map((i) => <li key={i.name}><strong>{i.name}</strong><span>{i.note}</span></li>)}
            </ul>
          ) : <p>No IPO is open or announced right now. When one is, its opening, closing, allotment and listing dates show up here.</p>}
          <Link href="/ipo" className={styles.cta}>See IPO dates</Link>
        </div>
      </section>

      <section {...show(4)}>
        <div data-ui className={styles.end}>
          <h2>Name your price. We&apos;ll do the watching.</h2>
          <Link href="/funds" className={styles.cta}>Set your first alert</Link>
          <Legal />
        </div>
      </section>

      {failed && <p className={styles.failed}>This browser cannot draw the 3D coins.</p>}
      <div className={styles.track} />
      <Switcher current="rupee" />
    </main>
  );
}
