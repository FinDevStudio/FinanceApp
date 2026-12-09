"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { day, indiaTime, money } from "@/lib/format";
import { clamp, ease, progressOf, range, reducedMotion, useFrame } from "../_lib/motion";
import { Switcher } from "../_lib/switcher";
import { birdMesh, createEngine, type Camera, type Frame, type Vec3 } from "./engine";
import { savePoster } from "./poster";
import { buildForest, buildSaplings, portrait, sapling, shot, signed, sizeOf, snapPrice, spanOf, STAGES, totalOf, type Fund, type Scene, type Stand } from "./scenes";
import { Search } from "./search";
import { createSound } from "./sound";
import { Timeline, type TimelineHandle } from "./timeline";
import { GROWN, ground, growPlant, readDays, type Day, type Plant } from "./tree";
import styles from "./bloom.module.css";

const KINDS = [
  { kind: 1, name: "Blossom", means: "a new high", tip: "A new high" },
  { kind: 0, name: "Green", means: "within 5% of the high", tip: "Near its high" },
  { kind: 2, name: "Yellow", means: "5 to 10% below it", tip: "5 to 10% below its high" },
  { kind: 3, name: "Rust", means: "over 10% below it", tip: "Over 10% below its high" },
];

type Mode = "intro" | "catch" | "idle" | "replay" | "scrub" | "shed" | "alert";
type Letter = { hit: number; price: number; rose: boolean; arrived: boolean };
type Grown = { fund: Fund; days: Day[]; plant: Plant; size: number; low: number; high: number };
type Props = {
  first: Fund | null;
  forest: Fund[];
  gold: { price24: number; price22: number; at: string } | null;
  ipos: { name: string; note: string }[];
};

const showsTree = (scene: Scene) => scene === "hero" || scene === "read" || scene === "price";

function deepestFall(fund: Fund, days: Day[]) {
  const low = days.reduce((worst, d, i) => (d.drop > days[worst].drop ? i : worst), 0);
  let peak = low;
  while (peak >= 0 && days[peak].kind !== 1) peak--;
  return { drop: days[low].drop * 100, low: fund.dates[low], peak: peak >= 0 ? fund.dates[peak] : null };
}

export function Bloom({ first, forest, gold, ipos }: Props) {
  const [fund, setFund] = useState(first);
  const [scene, setScene] = useState<Scene>("hero");
  const [focus, setFocus] = useState(-1);
  const [carat, setCarat] = useState(24);
  const [target, setTarget] = useState(0);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [never, setNever] = useState("");
  const [status, setStatus] = useState("");
  const [loud, setLoud] = useState(false);
  const [flat, setFlat] = useState(false);

  const page = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createEngine>>(null);
  const grown = useRef<Grown | null>(null);
  const clock = useRef<{ mode: Mode; since: number; T: number }>({ mode: "intro", since: 0, T: 0 });
  const camera = useRef<Camera | null>(null);
  const mood = useRef({ storm: 0, gold: 0, wind: 0, forest: 0 });
  const pointer = useRef({ x: -100, y: -100, px: 0, py: 0, over: false });
  const stands = useRef<Stand[]>([]);
  const growth = useRef(new Float32Array(8));
  const hover = useRef(-1);
  const flying = useRef(0);
  const drawn = useRef<Frame | null>(null);
  const sound = useRef<ReturnType<typeof createSound> | null>(null);
  const heard = useRef({ index: -1, at: 0 });
  const started = useRef(0);
  const requests = useRef(0);
  const timeline = useRef<TimelineHandle>(null);
  const letterBox = useRef<HTMLElement>(null);
  const dayTip = useRef<HTMLDivElement>(null);
  const treeTip = useRef<HTMLDivElement>(null);
  const stageTags = useRef<(HTMLSpanElement | null)[]>([]);

  const days = useMemo(() => (fund ? readDays(fund) : []), [fund]);
  const counts = useMemo(() => [0, 1, 2, 3].map((kind) => days.filter((d) => d.kind === kind).length), [days]);
  const story = useMemo(() => (fund ? { total: totalOf(fund), span: spanOf(fund), fall: deepestFall(fund, days) } : null), [fund, days]);

  useEffect(() => {
    const view = canvas.current!;
    const made = createEngine(view);
    engine.current = made;
    if (!made) { setFlat(true); return; }
    made.load("ground", { branches: new Float32Array(0), leaves: ground(7, 0, 0, 1, 520, 240) });
    // The grove is built once the main tree is already on screen.
    const later = window.setTimeout(() => {
      const grove = buildForest(forest, view.clientWidth / view.clientHeight);
      stands.current = grove.stands;
      made.load("forest", grove);
      made.load("saplings", buildSaplings());
    }, 1500);
    return () => { window.clearTimeout(later); made.destroy(); engine.current = null; };
  }, [forest]);

  useEffect(() => {
    if (!fund) return;
    const size = sizeOf(fund);
    const plant = growPlant(fund, { seed: Number(fund.code), group: 0, scale: size });
    grown.current = { fund, days: readDays(fund), plant, size, low: Math.min(...fund.values), high: Math.max(...fund.values) };
    engine.current?.load("main", plant);
    const still = reducedMotion();
    clock.current = { mode: still ? "idle" : "intro", since: performance.now(), T: still ? 1 : 0 };
    const sorted = [...fund.values].sort((a, b) => a - b);
    setTarget(snapPrice(sorted[Math.floor(sorted.length * 0.62)], fund.values));
    setLetter(null);
    setNever("");
  }, [fund]);

  useEffect(() => () => { sound.current?.close(); sound.current = null; }, []);
  useEffect(() => { if (scene !== "read") setFocus(-1); }, [scene]);

  /** The grove tree under a point on the screen, and where its top is. */
  const standAt = (x: number, y: number) => {
    const draw = engine.current;
    if (!draw || mood.current.forest < 0.6) return null;
    let found: { stand: Stand; at: [number, number] } | null = null;
    let best = 1;
    for (const stand of stands.current) {
      const middle = draw.project(stand.x, 2.2 * stand.scale, stand.z);
      const edge = draw.project(stand.x + 2.1 * stand.scale, 2.2 * stand.scale, stand.z);
      const top = draw.project(stand.x, 3.3 * stand.scale, stand.z);
      if (!middle || !edge || !top) continue;
      const far = Math.hypot(x - middle[0], y - middle[1]) / Math.max(26, Math.abs(edge[0] - middle[0]));
      if (far < best) { best = far; found = { stand, at: top }; }
    }
    return found;
  };

  async function pick(code: string, name: string) {
    const request = ++requests.current;
    const asked = performance.now();
    let problem = "That fund’s history did not load. Try again.";
    setStatus(`Growing ${name}…`);
    setLetter(null);
    clock.current = { mode: "shed", since: asked, T: clock.current.T };
    try {
      const response = await fetch(`/concepts/bloom/history?code=${code}`);
      const body = await response.json();
      if (!response.ok) { problem = body.error ?? problem; throw new Error(problem); }
      // Let the old leaves finish falling.
      await new Promise((done) => window.setTimeout(done, Math.max(0, 1300 - (performance.now() - asked))));
      if (request !== requests.current) return;
      setFund({ code, name, ...body });
      setStatus("");
    } catch {
      if (request !== requests.current) return;
      setStatus(problem);
      clock.current = { mode: "intro", since: performance.now(), T: 0 };
    }
  }

  const growUpClose = (code: string, name: string) => {
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    pick(code, name);
  };
  const latestClick = useRef<(x: number, y: number) => void>(() => {});
  latestClick.current = (x, y) => {
    if (scene !== "forest") return;
    const found = standAt(x, y);
    if (found) growUpClose(found.stand.fund.code, found.stand.fund.name);
  };

  useEffect(() => {
    const onControl = (el: EventTarget | null) => el instanceof Element && Boolean(el.closest("[data-ui], a, button, input, nav"));
    const move = (event: PointerEvent) => {
      const p = pointer.current;
      if (p.x >= 0) mood.current.wind = Math.min(1, mood.current.wind + Math.hypot(event.clientX - p.x, event.clientY - p.y) * 0.0012);
      p.x = event.clientX;
      p.y = event.clientY;
      p.over = !onControl(event.target);
      if (event.pointerType === "mouse") {
        p.px = (p.x / window.innerWidth) * 2 - 1;
        p.py = (p.y / window.innerHeight) * 2 - 1;
      }
    };
    const leave = () => { pointer.current.over = false; };
    const click = (event: MouseEvent) => { if (!onControl(event.target)) latestClick.current(event.clientX, event.clientY); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", move);
    window.addEventListener("click", click);
    window.addEventListener("scroll", leave, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      window.removeEventListener("click", click);
      window.removeEventListener("scroll", leave);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  useFrame((time, dt) => {
    const draw = engine.current, tree = grown.current, view = canvas.current, root = page.current;
    if (!draw || !tree || !view || !root) return;
    const now = performance.now();
    const calm = reducedMotion();
    started.current ||= time;

    // Which part of the page is in the middle of the screen.
    let here: Scene = "hero";
    let walked = 0;
    for (const section of root.querySelectorAll<HTMLElement>("section[data-scene]")) {
      const box = section.getBoundingClientRect();
      if (box.top <= window.innerHeight * 0.55 && box.bottom > window.innerHeight * 0.55) here = section.dataset.scene as Scene;
      if (section.dataset.scene === "ipo") walked = progressOf(section);
    }
    if (here !== scene) setScene(here);

    // The growth clock.
    const { days, plant } = tree;
    const end = days.length - 1;
    const c = clock.current;
    const t = (now - c.since) / 1000;
    let reach = plant.reach;
    let shed = 0;
    let flight = 0;
    if (c.mode === "intro") {
      reach *= ease(t / 1.4);
      c.T = 0.5 - 0.5 * Math.cos(Math.PI * range(t, 0.7, 7.4));
      if (t >= 7.4) c.mode = "idle";
    } else if (c.mode === "replay") {
      c.T = range(t, 0, 9);
      if (t >= 9) c.mode = "idle";
    } else if (c.mode === "shed") {
      shed = ease(t / 1.3);
    } else if (c.mode === "alert") {
      const climb = 0.9 + 3.4 * (flying.current / end);
      c.T = ((flying.current / end) * GROWN + 0.001) * Math.min(1, t / climb);
      flight = (t - climb) / 3;
      if (flight >= 1) {
        c.mode = "catch";
        setLetter((l) => l && { ...l, arrived: true });
        sound.current?.chime();
      }
    } else if (c.mode === "catch") {
      c.T = Math.min(1, c.T + dt * (showsTree(here) ? 0.3 : 1.2));
      if (c.T >= 1) c.mode = "idle";
    }
    // Once the reader moves on, finish growing so later parts show the whole tree.
    if (c.mode === "alert" && here !== "price") { c.mode = "catch"; setLetter(null); }
    if (!showsTree(here) && (c.mode === "intro" || c.mode === "replay" || c.mode === "scrub")) c.mode = "catch";
    const index = clamp(Math.floor((c.T / GROWN) * end + 1e-4), 0, end);

    // Weather and season.
    const toward = (value: number, goal: number, left: number) => (calm ? goal : value + (goal - value) * (1 - Math.pow(left, dt)));
    const m = mood.current;
    const moving = c.mode !== "idle" && c.mode !== "shed";
    const wet = showsTree(here) && focus < 0 ? ease(range(days[index].drop, 0.035, 0.12)) * (moving ? 1 : 0.35) : 0;
    m.storm = toward(m.storm, wet, 0.02);
    m.gold = toward(m.gold, here === "gold" ? 1 : 0, 0.16);
    m.wind = Math.max(0, m.wind - dt * 0.9);
    m.forest = here === "forest" && draw.has("forest") ? (calm ? 1 : Math.min(1, m.forest + dt / 5.5)) : Math.max(0, m.forest - dt * 1.4);

    const g = growth.current;
    g[0] = c.T;
    g[1] = m.forest;
    for (let i = 0; i < 5; i++) g[2 + i] = calm ? 1 : clamp(walked * 6.5 - i + 0.55);
    g[7] = 1;

    // The camera glides to the shot for this part of the page.
    const goal = shot(here, view.clientWidth / Math.max(1, view.clientHeight), walked, tree.size);
    const p = pointer.current;
    if (!calm) {
      goal.eye[0] += p.px * (here === "ipo" ? 0.15 : 0.5);
      goal.eye[1] -= p.py * 0.16;
    }
    const cam = (camera.current ??= { ...goal, eye: [goal.eye[0] - 1.4, goal.eye[1] + 0.5, goal.eye[2] * 1.5], target: [goal.target[0], goal.target[1], goal.target[2]] });
    const k = calm ? 1 : 1 - Math.pow(0.045, dt);
    for (let i = 0; i < 3; i++) {
      cam.eye[i] += (goal.eye[i] - cam.eye[i]) * k;
      cam.target[i] += (goal.target[i] - cam.target[i]) * k;
    }
    cam.shiftX += (goal.shiftX - cam.shiftX) * k;
    cam.shiftY += (goal.shiftY - cam.shiftY) * k;

    const sets: string[] = [];
    if (cam.target[0] > -17) {
      sets.push("ground", "main");
      if (m.forest > 0.001) sets.push("forest");
    }
    if (cam.target[0] < -8) sets.push("saplings");

    // The paper bird leaves from the day the price was reached and lands as a letter.
    let bird: Float32Array | null = null;
    let sparks: Float32Array | null = null;
    if (c.mode === "alert" && flight > 0 && letterBox.current) {
      const i = flying.current * 3;
      const from: Vec3 = [plant.sprigs[i], plant.sprigs[i + 1], plant.sprigs[i + 2]];
      const box = letterBox.current.getBoundingClientRect();
      const to = draw.unproject(((box.left + box.width / 2) / window.innerWidth) * 2 - 1, 1 - ((box.top + 14) / window.innerHeight) * 2, 3.6);
      const via: Vec3 = [(from[0] + to[0]) / 2 - 1.3, Math.max(from[1], to[1]) + 0.9, (from[2] + to[2]) / 2];
      const along = (s: number) => [0, 1, 2].map((a) => (1 - s) * (1 - s) * from[a] + 2 * (1 - s) * s * via[a] + s * s * to[a]) as Vec3;
      const s = ease(flight);
      const heading = [0, 1, 2].map((a) => (1 - s) * (via[a] - from[a]) + s * (to[a] - via[a])) as Vec3;
      bird = birdMesh(along(s), heading, Math.sin(time * 11) * 0.9 + 0.25, 0.82 - 0.34 * s, cam.eye);
      // A trail of sparks, and a flash on the day it set off from.
      sparks = new Float32Array(41 * 4);
      for (let i = 0; i < 40; i++) {
        const spot = along(ease(Math.max(0, flight - 0.03 - i * 0.011)));
        const drift = Math.sin(i * 12.9) * 0.1 * (i / 40), fall = (i / 40) ** 2 * 0.45;
        const twinkle = 0.75 + 0.35 * Math.sin(i * 5 + time * 9);
        sparks.set([spot[0] + drift, spot[1] + Math.cos(i * 7.3) * 0.1 * (i / 40) - fall, spot[2] + drift, flight - 0.03 - i * 0.011 > 0 ? (1 - i / 40) * twinkle : 0], i * 4);
      }
      sparks.set([...from, Math.max(0, 2.4 - flight * 6)], 160);
    }

    const frame: Frame = {
      time: calm ? 8 : time - started.current, camera: cam, grow: g, reach, shed, gold: m.gold, storm: m.storm,
      focus: showsTree(here) ? focus : -1, hover: hover.current, wind: calm ? 0 : m.wind, sets, bird, sparks,
    };
    draw.render(frame);
    drawn.current = frame;
    timeline.current?.show(index);

    if (sound.current) {
      sound.current.rain(m.storm);
      if (moving && index !== heard.current.index && now - heard.current.at > 100) {
        sound.current.note((tree.fund.values[index] - tree.low) / (tree.high - tree.low || 1));
        heard.current = { index, at: now };
      }
    }

    // Point at a cluster to read its day.
    let picked = -1;
    let spot: [number, number] | null = null;
    if (p.over && (here === "hero" || here === "read") && c.mode !== "shed" && c.mode !== "intro") {
      let best = 20 * 20;
      for (let i = 0; i <= index; i++) {
        const at = draw.project(plant.sprigs[i * 3], plant.sprigs[i * 3 + 1], plant.sprigs[i * 3 + 2]);
        if (!at) continue;
        const far = (at[0] - p.x) ** 2 + (at[1] - p.y) ** 2;
        if (far < best) { best = far; picked = i; spot = at; }
      }
    }
    hover.current = picked;
    const tip = dayTip.current;
    if (tip) {
      tip.style.opacity = spot ? "1" : "0";
      if (spot) {
        tip.style.transform = `translate(${spot[0]}px, ${spot[1]}px)`;
        if (tip.dataset.day !== `${tree.fund.code}:${picked}`) {
          tip.dataset.day = `${tree.fund.code}:${picked}`;
          tip.querySelector("b")!.textContent = day(tree.fund.dates[picked]);
          tip.querySelector("span")!.textContent = `${money(tree.fund.values[picked])}, ${signed(days[picked].change, 2)} that day`;
          tip.querySelector("em")!.textContent = KINDS.find((kind) => kind.kind === days[picked].kind)!.tip;
        }
      }
    }

    stageTags.current.forEach((tag, i) => {
      if (!tag) return;
      const { x, scale } = sapling(i);
      const at = here === "ipo" ? draw.project(x, 3.3 * scale + 0.14, 0) : null;
      tag.style.opacity = at && g[2 + i] > 0.6 ? "1" : "0";
      if (at) tag.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
    });

    const named = treeTip.current;
    if (named) {
      const found = here === "forest" && p.over ? standAt(p.x, p.y) : null;
      named.style.opacity = found ? "1" : "0";
      view.style.cursor = found ? "pointer" : "";
      if (found) {
        named.style.transform = `translate(${found.at[0]}px, ${found.at[1]}px)`;
        named.querySelector("b")!.textContent = found.stand.fund.name;
        named.querySelector("span")!.textContent = `${signed(totalOf(found.stand.fund), 0)} in ${spanOf(found.stand.fund)}`;
      }
    }
  });

  const replay = () => {
    setLetter(null);
    setNever("");
    clock.current = { mode: "replay", since: performance.now(), T: 0 };
  };
  const scrub = (fraction: number) => {
    setLetter(null);
    clock.current = { mode: "scrub", since: performance.now(), T: fraction >= 0.995 ? 1 : fraction * GROWN + 0.0005 };
  };
  const changeTarget = (price: number) => {
    if (clock.current.mode === "alert") clock.current.mode = "catch";
    setTarget(price);
    setLetter(null);
    setNever("");
  };
  const tryPrice = () => {
    if (!fund) return;
    const rose = target >= fund.values[0];
    const hit = fund.values.findIndex((value) => (rose ? value >= target : value <= target));
    if (hit < 0) {
      setLetter(null);
      setNever(`It never reached ${money(target)} in these ${spanOf(fund)}. Try a price between ${money(Math.min(...fund.values))} and ${money(Math.max(...fund.values))}.`);
      return;
    }
    setNever("");
    flying.current = hit;
    setLetter({ hit, price: target, rose, arrived: false });
    clock.current = { mode: "alert", since: performance.now(), T: 0 };
  };
  const toggleSound = () => {
    if (sound.current) {
      sound.current.close();
      sound.current = null;
      setLoud(false);
      return;
    }
    sound.current = createSound();
    sound.current.chime();
    setLoud(true);
  };
  const save = () => {
    const draw = engine.current, frame = drawn.current, tree = grown.current;
    if (!draw || !frame || !tree) return;
    const picture = draw.snapshot({
      ...frame, camera: portrait(tree.size), grow: new Float32Array([1, 0, 0, 0, 0, 0, 0, 1]), reach: tree.plant.reach,
      shed: 0, gold: 0, storm: 0, focus: -1, hover: -1, wind: 0, sets: ["ground", "main"], bird: null, sparks: null,
    }, 1080, 1350);
    const { dates } = tree.fund;
    const heading = page.current?.querySelector("h1");
    savePoster(picture, {
      code: tree.fund.code,
      name: tree.fund.name,
      summary: `${signed(totalOf(tree.fund))} in ${spanOf(tree.fund)}`,
      period: `${day(dates[0])} to ${day(dates[dates.length - 1])}`,
    }, heading ? getComputedStyle(heading).fontFamily : "serif");
  };

  return (
    <main ref={page} className={styles.page} data-scene={scene} data-flat={flat || undefined}>
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      <div className={styles.veil} aria-hidden="true" />

      <header className={styles.header} data-ui>
        <Link href="/" className={styles.brand}>fundscope</Link>
        <nav aria-label="Main">
          <button type="button" className={styles.sound} aria-pressed={loud} onClick={toggleSound}>{loud ? "Sound on" : "Sound off"}</button>
          <Link href="/funds">Funds</Link>
          <Link href="/gold">Gold</Link>
          <Link href="/ipo">IPOs</Link>
          <Link href="/login" className={styles.signin}>Sign in</Link>
        </nav>
      </header>

      <section data-scene="hero" className={styles.scene}>
        <div className={styles.column} data-ui>
          <h1><span>Money doesn’t grow on trees.</span> <span>See what yours did.</span></h1>
          <p className={styles.lead}>
            {fund && story
              ? `This one is ${story.span} of ${fund.name}. Every cluster of leaves is one real trading day.`
              : "Fund prices did not load, so there is no tree yet. Reload the page in a minute."}
          </p>
          <Search onPick={pick} />
          <p role="status" className={styles.status}>{flat ? "This browser cannot draw the 3D tree. The chart below still works." : status}</p>
        </div>
      </section>

      <section data-scene="read" className={`${styles.scene} ${styles.low}`}>
        {story && (
          <div className={styles.column} data-ui>
            <h2>Your tree keeps a diary.</h2>
            <ul className={styles.legend}>
              {KINDS.map((k) => (
                <li key={k.kind}>
                  <button type="button" aria-pressed={focus === k.kind}
                    onPointerEnter={(e) => { if (e.pointerType === "mouse") setFocus(k.kind); }}
                    onPointerLeave={(e) => { if (e.pointerType === "mouse") setFocus(-1); }}
                    onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setFocus(k.kind); }}
                    onBlur={() => setFocus(-1)}
                    onClick={() => setFocus((now) => (now === k.kind && window.matchMedia("(hover: none)").matches ? -1 : k.kind))}>
                    <i data-kind={k.kind} aria-hidden="true" />
                    <strong>{k.name}</strong>
                    <span>{k.means}</span>
                    <em>{counts[k.kind].toLocaleString("en-IN")} {counts[k.kind] === 1 ? "day" : "days"}</em>
                  </button>
                </li>
              ))}
            </ul>
            <p className={styles.lead}>
              {story.fall.drop < 3.5
                ? `It never fell far enough to rain. The deepest dip was ${story.fall.drop.toFixed(1)}%.`
                : `When it fell, it rained. The deepest fall was ${story.fall.drop.toFixed(1)}%, ${story.fall.peak ? `from ${day(story.fall.peak)} to ${day(story.fall.low)}` : `below an earlier high, on ${day(story.fall.low)}`}.`}
            </p>
            <p className={styles.small}>Point at any cluster on the tree to read that day.</p>
          </div>
        )}
      </section>

      <section data-scene="price" className={styles.scene}>
        {fund && (
          <div className={styles.column} data-ui>
            <h2>Name your price.</h2>
            <p className={styles.lead}>Drag the gold line on the chart to a price you care about. Then replay, and watch the tree for a bird.</p>
            <p className={styles.big}>{money(target)}</p>
            <button type="button" className={styles.cta} onClick={tryPrice}>Replay with this price</button>
            <p role="status" className={styles.status}>{never}</p>
          </div>
        )}
        <article ref={letterBox} className={styles.letter} data-in={(letter?.arrived && scene === "price") || undefined} data-ui aria-live="polite">
          {fund && letter && (
            <>
              <p>From fundscope</p>
              <h3>{fund.name} {letter.rose ? "reached" : "fell to"} {money(letter.price)}</h3>
              <p>This email would have reached you on {day(fund.dates[letter.hit])}.</p>
              <div>
                <Link href={`/funds/${fund.code}`}>Set this alert for real</Link>
                <button type="button" onClick={() => setLetter(null)}>Close</button>
              </div>
            </>
          )}
        </article>
      </section>

      <section data-scene="gold" className={`${styles.scene} ${styles.low}`}>
        <div className={styles.column} data-ui>
          <h2>Gold has its own season.</h2>
          {gold ? (
            <>
              <p className={styles.lead}>Every May, amaltas trees drip gold. Here, so does yours. One gram costs:</p>
              <p className={styles.big}>{money(carat === 24 ? gold.price24 : gold.price22, 0)}</p>
              <div role="group" aria-label="Gold purity" className={styles.toggle}>
                {[24, 22].map((k) => <button key={k} type="button" aria-pressed={carat === k} onClick={() => setCarat(k)}>{k} carat</button>)}
              </div>
              <p className={styles.small}>As of {indiaTime(gold.at)}. World price plus import duty. GST and making charges are extra.</p>
            </>
          ) : (
            <p className={styles.lead}>The gold price did not load. You can try the gold page.</p>
          )}
          <Link href="/gold" className={styles.cta}>Set a gold alert</Link>
        </div>
      </section>

      <section data-scene="ipo" className={styles.ipo}>
        <div className={styles.pin}>
          <div className={styles.centre} data-ui>
            <h2>Every IPO starts as a seed.</h2>
            <p className={styles.lead}>See when each one opens and closes, how many bids came in, when shares are allotted and the day it lists.</p>
          </div>
          <div className={styles.ipos} data-ui>
            {ipos.length
              ? <ul>{ipos.map((item) => <li key={item.name}><strong>{item.name}</strong><span>{item.note}</span></li>)}</ul>
              : <p>No IPO is open or announced right now.</p>}
            <Link href="/ipo" className={styles.cta}>See all IPOs</Link>
          </div>
        </div>
      </section>

      <section data-scene="forest" className={styles.forest}>
        <div className={styles.centre} data-ui>
          <h2>{forest.length ? `${forest.length} funds. ${forest.length} different trees.` : "A tree for every fund."}</h2>
          <p className={styles.lead}>No two had the same history, so no two grew alike. Tap a tree to see it up close.</p>
          <ul className={styles.keys}>
            {forest.map((f) => <li key={f.code}><button type="button" onClick={() => growUpClose(f.code, f.name)}>Grow {f.name}</button></li>)}
          </ul>
        </div>
        <footer className={styles.end} data-ui>
          <Link href="/funds" className={styles.cta}>Set your first alert</Link>
          <p>Well-known funds picked by us, not a ranking or advice. Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.</p>
        </footer>
      </section>

      {fund && story && (
        <Timeline ref={timeline} name={fund.name} summary={`${signed(story.total)} in ${story.span}`} dates={fund.dates} values={fund.values} days={days}
          hidden={!showsTree(scene)} target={scene === "price" ? target : null}
          onTarget={changeTarget} onScrub={scrub} onReplay={replay} onSave={save} />
      )}

      <div ref={dayTip} className={styles.tip} aria-hidden="true"><p><b /><span /><em /></p></div>
      <div ref={treeTip} className={styles.tip} aria-hidden="true"><p><b /><span /></p></div>
      {STAGES.map((name, i) => (
        <span key={name} ref={(el) => { stageTags.current[i] = el; }} className={styles.stage} aria-hidden="true"><span>{name}</span></span>
      ))}
      <Switcher current="bloom" />
    </main>
  );
}
