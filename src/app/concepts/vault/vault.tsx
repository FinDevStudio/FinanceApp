"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { indiaTime, money } from "@/lib/format";
import { Switcher } from "../_lib/switcher";
import { Header, Legal } from "../_three/chrome";
import { Spark } from "../_three/spark";
import { useStage } from "../_three/stage";
import { signed, type StageData } from "../_three/types";
import { buildVault, type VaultLive } from "./world";
import styles from "./vault.module.css";

/** Where on the scroll each block of words is shown. */
const PANELS: [number, number][] = [[0, 0.09], [0.15, 0.47], [0.61, 0.76], [0.8, 0.935], [0.96, 1.01]];

export function Vault({ data }: { data: StageData }) {
  const { funds, gold, ipos, fundCount } = data;
  const [panel, setPanel] = useState(0);
  const [grams, setGrams] = useState(10);
  const [carat, setCarat] = useState(24);
  const [selected, setSelected] = useState(-1);

  const live = useRef<VaultLive>({ grams: 10, selected: -1, onProgress: () => {}, onPick: () => {} });
  live.current.grams = grams;
  live.current.selected = selected;
  live.current.onPick = setSelected;
  live.current.onProgress = (p) => {
    const next = PANELS.findIndex(([from, to]) => p >= from && p <= to);
    if (next !== panel) setPanel(next);
  };

  const { host, failed } = useStage({ background: 0x070608, fov: 35, exposure: 1.05, bloom: [0.35, 0.55, 0.88] }, (stage) => buildVault(stage, funds, live));

  const fund = panel === 3 ? funds[selected] : undefined;
  const rate = gold ? (carat === 24 ? gold.price24 : gold.price22) : 0;
  const show = (i: number) => ({ className: styles.panel, "data-on": panel === i || undefined, inert: panel !== i });

  return (
    <main className={styles.page}>
      <div ref={host} className={styles.stage} aria-hidden="true" />
      <div className={styles.shade} data-panel={panel} aria-hidden="true" />
      <Header />

      <section {...show(0)}>
        <div data-ui>
          <h1>Open the vault.</h1>
          <p>Mutual funds, gold and IPOs, watched for you. Scroll to unlock the door.</p>
        </div>
      </section>

      <section {...show(1)}>
        <div data-ui>
          <h2>Under watch, day and night.</h2>
          <p>{fundCount ? `${fundCount.toLocaleString("en-IN")} mutual fund schemes` : "Every mutual fund scheme"}, with new AMFI prices every day. Name a price and we email you when it gets there.</p>
        </div>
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
        <div data-ui className={styles.top}>
          <h2>{funds.length ? "Every box holds a fund." : "Fund prices did not load."}</h2>
          <p>{funds.length ? "Each plate shows its return over one year. Tap a box to open it." : "Reload the page in a minute."}</p>
          <ul className={styles.keys}>
            {funds.map((f, i) => <li key={f.code}><button type="button" onClick={() => setSelected(i)}>Open {f.name}</button></li>)}
          </ul>
        </div>
      </section>

      {fund && (
        <article className={styles.card} data-ui>
          <h3>{fund.name}</h3>
          <dl>
            <div><dt>1 year</dt><dd data-down={fund.y1 < 0 || undefined}>{signed(fund.y1)}</dd></div>
            <div><dt>5 years</dt><dd data-down={fund.y5 < 0 || undefined}>{signed(fund.y5)}</dd></div>
            <div><dt>Latest price</dt><dd>{money(fund.values[fund.values.length - 1])}</dd></div>
          </dl>
          <Spark fund={fund} />
          <div className={styles.row}>
            <Link href={`/funds/${fund.code}`} className={styles.cta}>Set an alert</Link>
            <button type="button" onClick={() => setSelected(-1)}>Close the box</button>
          </div>
        </article>
      )}

      <section {...show(4)}>
        <div data-ui className={styles.end}>
          <h2>Name your price. We keep watch.</h2>
          <Link href="/funds" className={styles.cta}>Set your first alert</Link>
          <p className={styles.ipos}>
            {ipos.length ? ipos.map((i) => `${i.name}: ${i.note.toLowerCase()}`).join(". ") + ". " : "Watching IPOs too: opening, closing, allotment and listing dates. "}
            <Link href="/ipo">See IPOs</Link>
          </p>
          <Legal />
        </div>
      </section>

      {panel === 0 && <p className={styles.hint} aria-hidden="true">Scroll</p>}
      {failed && <p className={styles.failed}>This browser cannot draw the 3D vault.</p>}
      <div className={styles.track} />
      <Switcher current="vault" />
    </main>
  );
}
