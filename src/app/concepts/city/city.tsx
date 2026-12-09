"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { indiaTime, money } from "@/lib/format";
import { Switcher } from "../_lib/switcher";
import { Header, Legal } from "../_three/chrome";
import { Spark } from "../_three/spark";
import { useStage } from "../_three/stage";
import { signed, type StageData } from "../_three/types";
import { buildCity, type CityLive } from "./world";
import styles from "./city.module.css";

/** Where on the scroll each block of words is shown. */
const PANELS: [number, number][] = [[0, 0.09], [0.18, 0.46], [0.52, 0.64], [0.68, 0.8], [0.83, 0.93], [0.96, 1.01]];

export function City({ data }: { data: StageData }) {
  const { funds, gold, ipos, fundCount } = data;
  const [panel, setPanel] = useState(0);
  const [years, setYears] = useState<1 | 5>(5);
  const [selected, setSelected] = useState(-1);
  const [carat, setCarat] = useState(24);

  const live = useRef<CityLive>({ years: 5, selected: -1, onProgress: () => {}, onPick: () => {} });
  live.current.years = years;
  live.current.selected = panel === 1 ? selected : -1;
  live.current.onPick = setSelected;
  live.current.onProgress = (p) => {
    const next = PANELS.findIndex(([from, to]) => p >= from && p <= to);
    if (next !== panel) setPanel(next);
  };

  const { host, failed } = useStage({ background: 0x050b1c, fov: 36, exposure: 1.05, bloom: [0.55, 0.5, 0.72] }, (stage) => buildCity(stage, data, live));

  const fund = panel === 1 ? funds[selected] : undefined;
  const rate = gold ? (carat === 24 ? gold.price24 : gold.price22) : 0;
  const show = (i: number) => ({ className: styles.panel, "data-on": panel === i || undefined, inert: panel !== i });

  return (
    <main className={styles.page}>
      <div ref={host} className={styles.stage} aria-hidden="true" />
      <div className={styles.shade} data-panel={panel} aria-hidden="true" />
      <Header />

      <section {...show(0)}>
        <div data-ui>
          <h1>A city built from real returns.</h1>
          <p>Every lit tower is a mutual fund. The taller it stands, the more it has gained. Scroll to fly in.</p>
        </div>
      </section>

      <section {...show(1)}>
        <div data-ui className={styles.top}>
          <h2>{funds.length ? "The skyline" : "Fund prices did not load"}</h2>
          <div role="group" aria-label="Return period" className={styles.toggle}>
            {([1, 5] as const).map((y) => <button key={y} type="button" aria-pressed={years === y} onClick={() => setYears(y)}>{y === 1 ? "1 year" : "5 years"}</button>)}
          </div>
          <p>Coral blocks lost money. Tap a tower.</p>
          <ul className={styles.keys}>
            {funds.map((f, i) => <li key={f.code}><button type="button" onClick={() => setSelected(i)}>Show {f.name}</button></li>)}
          </ul>
        </div>
      </section>

      {fund && (
        <article className={styles.card} data-ui>
          <h3>{fund.name}</h3>
          <dl>
            <div><dt>1 year</dt><dd data-down={fund.y1 < 0 || undefined}>{signed(fund.y1)}</dd></div>
            <div><dt>5 years</dt><dd data-down={fund.y5 < 0 || undefined}>{signed(fund.y5)}</dd></div>
            <div><dt>Latest price</dt><dd data-plain>{money(fund.values[fund.values.length - 1])}</dd></div>
          </dl>
          <Spark fund={fund} />
          <div className={styles.row}>
            <Link href={`/funds/${fund.code}`} className={styles.cta}>Set an alert</Link>
            <button type="button" onClick={() => setSelected(-1)}>Close</button>
          </div>
        </article>
      )}

      <section {...show(2)}>
        <div data-ui>
          <h2>New prices every evening.</h2>
          <p>{fundCount ? `${fundCount.toLocaleString("en-IN")} schemes` : "Every scheme"}, updated from AMFI. Name a price or a fall, and we email you when your fund gets there.</p>
          <Link href="/funds" className={styles.cta}>Find your fund</Link>
        </div>
      </section>

      <section {...show(3)}>
        <div data-ui>
          <h2>The gold exchange.</h2>
          {gold ? (
            <>
              <p className={styles.big}>{money(rate * 10, 0)}</p>
              <p>10 grams of {carat} carat gold.</p>
              <div role="group" aria-label="Gold purity" className={styles.toggle}>
                {[24, 22].map((k) => <button key={k} type="button" aria-pressed={carat === k} onClick={() => setCarat(k)}>{k} carat</button>)}
              </div>
              <small>As of {indiaTime(gold.at)}. World price plus import duty. GST and making charges are extra.</small>
            </>
          ) : <p>The gold price did not load. You can try the gold page.</p>}
          <Link href="/gold" className={styles.cta}>Set a gold alert</Link>
        </div>
      </section>

      <section {...show(4)}>
        <div data-ui>
          <h2>Going up next.</h2>
          {ipos.length ? (
            <ul className={styles.list}>
              {ipos.map((i) => <li key={i.name}><strong>{i.name}</strong><span>{i.note}</span></li>)}
            </ul>
          ) : <p>No IPO is open or announced right now. When one is, its dates show up here.</p>}
          <Link href="/ipo" className={styles.cta}>See IPO dates</Link>
        </div>
      </section>

      <section {...show(5)}>
        <div data-ui className={styles.end}>
          <h2>Name your price. We watch the city.</h2>
          <Link href="/funds" className={styles.cta}>Set your first alert</Link>
          <Legal />
        </div>
      </section>

      {failed && <p className={styles.failed}>This browser cannot draw the 3D city.</p>}
      <div className={styles.track} />
      <Switcher current="city" />
    </main>
  );
}
