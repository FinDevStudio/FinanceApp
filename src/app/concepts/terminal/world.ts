import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { along, ease, range, scrolled, type Key } from "../_three/path";
import { damp, paint, repaint, studio, type Stage, type World } from "../_three/stage";
import type { StageData } from "../_three/types";
import { money } from "@/lib/format";
import { monthName, reached, type Candle, type Direction } from "./candles";

export type TerminalLive = {
  candles: Candle[];
  level: number;
  direction: Direction;
  onProgress: (p: number) => void;
  onLevel: (level: number) => void;
};

const UP = 0x0fb57a, DOWN = 0xef4d5a, BLUE = 0x2f5fff;
const WIDTH = 20, HEIGHT = 8, FLOOR = 0.8;
const GOLD_AT = 20, IPO_AT = 32;

const PATH: Key[] = [
  { p: 0, eye: [-16, 9.5, 28], look: [1.5, 4, 0], shift: 0.56 },
  { p: 0.13, eye: [-10, 8, 25], look: [0, 3.8, 0], shift: 0.46 },
  { p: 0.24, eye: [-0.6, 6.4, 31], look: [-0.6, 3.7, 0], shift: 0 },
  { p: 0.54, eye: [-0.6, 6.2, 30.5], look: [-0.6, 3.7, 0], shift: 0 },
  { p: 0.68, eye: [GOLD_AT - 3, 6, 16], look: [GOLD_AT, 3.7, 0], shift: 0.4 },
  { p: 0.76, eye: [GOLD_AT + 1.5, 5.6, 15.5], look: [GOLD_AT, 3.7, 0], shift: 0.4 },
  { p: 0.84, eye: [IPO_AT - 3, 6, 16], look: [IPO_AT, 3.7, 0], shift: 0.4 },
  { p: 0.91, eye: [IPO_AT + 1.5, 5.6, 15.5], look: [IPO_AT, 3.7, 0], shift: 0.4 },
  { p: 1, eye: [11, 17, 46], look: [11, 2.4, 0], shift: 0 },
];

/** A flat label that faces the viewer. */
function tag(width: number, height: number, scale: number) {
  const map = paint(width, height, () => {});
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  sprite.scale.set(scale, (scale * height) / width, 1);
  return { sprite, map };
}

export function buildTerminal(stage: Stage, data: StageData, live: { current: TerminalLive }): World {
  const { scene, camera, renderer } = stage;
  // A white studio: colours should come out exactly as chosen, with no film curve or glow.
  renderer.toneMapping = THREE.NoToneMapping;
  stage.bloom.enabled = false;
  renderer.domElement.style.touchAction = "pan-y";
  scene.fog = new THREE.Fog(0xeef1f4, 48, 100);
  scene.environment = studio(renderer, 0x8c97a6, [
    { color: 0xffffff, power: 2.2, at: [0, 9, 3], size: [14, 5] },
    { color: 0xffffff, power: 1.6, at: [-9, 3, 5], size: [2, 8] },
    { color: 0xbcd0ff, power: 1.2, at: [9, 2, -3], size: [3, 7] },
  ]);
  scene.environmentIntensity = 0.35;

  const add = <T extends THREE.Object3D>(object: T, parent: THREE.Object3D = scene) => { parent.add(object); return object; };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    return add(made, parent);
  };

  add(new THREE.HemisphereLight(0xffffff, 0x8f9db3, 1.25));
  const sun = add(new THREE.DirectionalLight(0xffffff, 2.1));
  sun.position.set(6, 20, 12);
  sun.target.position.set(12, 0, 0);
  add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 18, bottom: -18, near: 1, far: 60 });
  sun.shadow.radius = 5;

  const floor = mesh(new THREE.PlaneGeometry(240, 120), new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const grid = add(new THREE.GridHelper(120, 80, 0xc9d2de, 0xdbe1e9));
  grid.position.set(10, 0.005, 0);

  // Candles are made once and reshaped when the fund changes.
  const count = live.current.candles.length || (stage.size.tall ? 36 : 60);
  const step = WIDTH * (stage.size.tall ? 0.64 : 1) / count;
  const left = -(step * (count - 1)) / 2;
  const half = (step * count) / 2;
  const body = new RoundedBoxGeometry(1, 1, 1, 2, 0.12);
  const wick = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const markPaint = new THREE.MeshBasicMaterial({ color: BLUE, toneMapped: false });
  const candles = Array.from({ length: count }, (_, i) => {
    const material = new THREE.MeshStandardMaterial({ color: UP, roughness: 0.32, metalness: 0.08 });
    const box = mesh(body, material, left + i * step, FLOOR, 0);
    const line = mesh(wick, material, left + i * step, FLOOR, 0);
    box.castShadow = line.castShadow = true;
    // A blue tile on the floor marks a month that reached the alert price.
    const mark = mesh(body, markPaint, left + i * step, 0.06, 0);
    mark.scale.set(step * 0.78, 0.1, 1.4);
    return { box, line, mark, material, now: { open: FLOOR, close: FLOOR, high: FLOOR, low: FLOOR } };
  });

  // A pane of glass behind the candles tracing month-end prices.
  const area = mesh(new THREE.PlaneGeometry(1, 1, count - 1, 1), new THREE.MeshBasicMaterial({ color: 0x7f9bd8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), 0, 0, -1.5);
  area.frustumCulled = false;
  const edge = add(new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3)), new THREE.LineBasicMaterial({ color: 0x5d7fd0 })));
  edge.frustumCulled = false;

  // The alert price: a blue sheet that can be dragged up and down.
  const sheet = add(new THREE.Group());
  mesh(new THREE.BoxGeometry(half * 2 + 0.7, 0.045, 2.2), new THREE.MeshStandardMaterial({ color: BLUE, transparent: true, opacity: 0.2, roughness: 0.2, depthWrite: false }), 0, 0, -0.2, sheet);
  const rim = new THREE.MeshBasicMaterial({ color: BLUE, toneMapped: false });
  mesh(new THREE.BoxGeometry(half * 2 + 0.7, 0.055, 0.055), rim, 0, 0, 0.9, sheet);
  const knob = mesh(new THREE.SphereGeometry(0.32, 32, 20), new THREE.MeshStandardMaterial({ color: BLUE, roughness: 0.25, metalness: 0.2 }), half + 0.4, 0, 0.9, sheet);
  knob.castShadow = true;
  const grab = mesh(new THREE.BoxGeometry(half * 2 + 1.6, 0.8, 0.8), new THREE.MeshBasicMaterial({ visible: false }), 0.4, 0, 0.9, sheet);
  const price = tag(512, 144, 3.2);
  price.sprite.position.set(half - 1.1, 0.62, 0.9);
  sheet.add(price.sprite);

  const pin = add(new THREE.Group());
  const stem = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), rim, 0, 0, 0, pin);
  const head = mesh(new THREE.SphereGeometry(0.17, 24, 16), rim, 0, 0, 0, pin);
  const last = tag(640, 160, 4.4);
  pin.add(last.sprite);

  const ticks = Array.from({ length: 5 }, () => {
    const made = tag(320, 90, 2);
    add(made.sprite).position.x = -half - 1.4;
    return made;
  });
  const years = Array.from({ length: 7 }, () => {
    const made = tag(256, 90, 1.7);
    add(made.sprite);
    return made;
  });

  const write = (map: THREE.CanvasTexture, text: string, colour: string, size = 46, fill?: string) => repaint(map, (pen, w, h) => {
    if (fill) {
      pen.fillStyle = fill;
      pen.beginPath();
      pen.roundRect(4, 4, w - 8, h - 8, 30);
      pen.fill();
    }
    pen.fillStyle = colour;
    pen.font = `700 ${size}px system-ui`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(text, w / 2, h / 2 + 2);
  });

  // The two screens further along the studio.
  const screen = (x: number, draw: (pen: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const frame = mesh(new RoundedBoxGeometry(8.4, 5.4, 0.28, 3, 0.14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), x, 3.9, -0.6);
    frame.castShadow = true;
    mesh(new THREE.PlaneGeometry(8, 5), new THREE.MeshBasicMaterial({ map: paint(1280, 800, draw), toneMapped: false }), 0, 0, 0.15, frame);
    mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 16), new THREE.MeshStandardMaterial({ color: 0xaab4c3, metalness: 0.8, roughness: 0.3 }), x, 0.6, -0.8);
    return frame;
  };
  const heading = (pen: CanvasRenderingContext2D, text: string) => {
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, 1280, 800);
    pen.fillStyle = "#0d1321";
    pen.font = "800 66px system-ui";
    pen.fillText(text, 80, 130);
    pen.fillStyle = "#dfe5ee";
    pen.fillRect(80, 170, 1120, 4);
  };
  const goldScreen = screen(GOLD_AT, (pen) => {
    heading(pen, "Gold, one gram");
    [["24 carat", data.gold?.price24], ["22 carat", data.gold?.price22]].forEach(([label, value], i) => {
      pen.fillStyle = "#6a7488";
      pen.font = "600 48px system-ui";
      pen.fillText(String(label), 80, 280 + i * 250);
      pen.fillStyle = "#a9760f";
      pen.font = "800 150px system-ui";
      pen.fillText(typeof value === "number" ? money(value, 0) : "No price", 80, 420 + i * 250);
    });
  });
  const ingotShape = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.4, 0.3).lineTo(-0.4, 0.3).closePath();
  const ingot = mesh(
    new THREE.ExtrudeGeometry(ingotShape, { depth: 1.55, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }).center(),
    new THREE.MeshStandardMaterial({ color: 0xe9ac2c, metalness: 0.75, roughness: 0.28, emissive: 0x3a2500 }),
    GOLD_AT + 2.4, 3.2, 1.6,
  );
  ingot.scale.setScalar(1.5);
  ingot.castShadow = true;
  const ipoScreen = screen(IPO_AT, (pen) => {
    heading(pen, "IPOs coming up");
    pen.font = "600 46px system-ui";
    if (!data.ipos.length) {
      pen.fillStyle = "#6a7488";
      pen.fillText("None open or announced right now.", 80, 300);
    }
    data.ipos.forEach((ipo, i) => {
      pen.fillStyle = "#0d1321";
      pen.font = "700 50px system-ui";
      pen.fillText(ipo.name.length > 38 ? `${ipo.name.slice(0, 37)}…` : ipo.name, 80, 290 + i * 170);
      pen.fillStyle = "#2f5fff";
      pen.font = "600 44px system-ui";
      pen.fillText(ipo.note, 80, 352 + i * 170);
    });
  });

  // The bell that rings on listing day.
  const brass = new THREE.MeshStandardMaterial({ color: 0xe2a52a, metalness: 0.75, roughness: 0.26, emissive: 0x352100, side: THREE.DoubleSide });
  const bell = add(new THREE.Group());
  bell.position.set(IPO_AT + 2.4, 4.1, 1.5);
  const profile = [[0.04, 0], [0.3, -0.06], [0.52, -0.3], [0.6, -0.8], [0.7, -1.25], [0.98, -1.62], [1.04, -1.74]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(new THREE.LatheGeometry(profile, 48), brass, 0, 0, 0, bell).castShadow = true;
  mesh(new THREE.TorusGeometry(0.2, 0.07, 16, 32), brass, 0, 0.18, 0, bell);
  mesh(new THREE.SphereGeometry(0.2, 24, 16), brass, 0, -1.76, 0, bell).castShadow = true;

  let drawn: Candle[] | null = null;
  let low = 0, high = 1;
  const toY = (value: number) => FLOOR + ((value - low) / (high - low || 1)) * HEIGHT;
  const toValue = (y: number) => low + ((y - FLOOR) / HEIGHT) * (high - low);

  const relabel = (list: Candle[]) => {
    const lowest = Math.min(...list.map((c) => c.low)), highest = Math.max(...list.map((c) => c.high));
    low = lowest - (highest - lowest) * 0.04;
    high = highest + (highest - lowest) * 0.1;
    ticks.forEach((tick, i) => {
      const value = low + ((high - low) * i) / 4;
      write(tick.map, money(value, value < 100 ? 1 : 0), "#6a7488");
      tick.sprite.position.y = toY(value);
    });
    let used = 0;
    list.forEach((c, i) => {
      if (!c.month.endsWith("-01") || used >= years.length) return;
      write(years[used].map, c.month.slice(0, 4), "#6a7488");
      years[used].sprite.position.set(left + i * step, 0.1, 2.8);
      years[used].sprite.visible = true;
      used += 1;
    });
    years.slice(used).forEach((y) => (y.sprite.visible = false));
  };

  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const upright = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.9);
  const spot = new THREE.Vector3();
  const soft = new THREE.Color(), pale = new THREE.Color(0xc3ccd8);
  let p = 0, started = false, dragging = false, wasDown = false, turn = 0, grabbedX = 0, turnedFrom = 0, age = 0;
  let written = "";

  return {
    update(time, dt) {
      const goal = scrolled();
      p = !started || stage.calm ? goal : damp(p, goal, dt, 0.006);
      started = true;
      live.current.onProgress(p);

      const { candles: list, level, direction } = live.current;
      if (list !== drawn && list.length) {
        drawn = list;
        relabel(list);
      }
      if (drawn) age += dt;

      const chartTime = p < 0.6;
      const alerting = p > 0.18 && p < 0.58;
      const hits = drawn?.map((c) => reached(c, level, direction)) ?? [];
      const latest = hits.lastIndexOf(true);

      candles.forEach((candle, i) => {
        const c = drawn?.[drawn.length - count + i];
        // Candles stand up one after another, left to right.
        const ready = c && (stage.calm || age > i * 0.018);
        const target = ready ? c : null;
        const now = candle.now;
        for (const key of ["open", "close", "high", "low"] as const) {
          const to = target ? toY(target[key]) : FLOOR;
          now[key] = stage.calm ? to : damp(now[key], to, dt, 0.004);
        }
        const bottom = Math.min(now.open, now.close), top = Math.max(now.open, now.close);
        candle.box.position.y = (bottom + top) / 2;
        candle.box.scale.set(step * 0.76, Math.max(0.09, top - bottom), step * 2.4);
        candle.line.position.y = (now.high + now.low) / 2;
        candle.line.scale.set(step * 0.17, Math.max(0.05, now.high - now.low), step * 0.17);
        candle.box.visible = candle.line.visible = Boolean(drawn);
        const rising = c ? c.close >= c.open : true;
        const lit = alerting && hits[hits.length - count + i];
        soft.setHex(rising ? UP : DOWN);
        if (alerting && !lit) soft.lerp(pale, 0.6);
        candle.material.color.lerp(soft, Math.min(1, dt * 12));
        candle.mark.visible = Boolean(lit);
      });

      if (drawn) {
        const position = area.geometry.getAttribute("position");
        const lines = edge.geometry.getAttribute("position");
        candles.forEach((candle, i) => {
          const x = left + i * step, y = candle.now.close;
          position.setXYZ(i, x, y, 0);
          position.setXYZ(i + count, x, 0, 0);
          lines.setXYZ(i, x, y, -1.5);
        });
        position.needsUpdate = lines.needsUpdate = true;
      }

      const y = THREE.MathUtils.clamp(toY(level), 0.15, FLOOR + HEIGHT + 0.5);
      sheet.visible = Boolean(drawn) && chartTime && p > 0.14;
      sheet.position.y = stage.calm ? y : damp(sheet.position.y, y, dt, 0.0005);
      const text = money(level, level < 100 ? 2 : 0);
      if (text !== written) {
        written = text;
        write(price.map, text, "#fff", 66, "#2f5fff");
      }
      // Axis labels would clutter the opening view.
      const axes = ease(range(p, 0.11, 0.2));
      for (const { sprite } of [...ticks, ...years]) sprite.material.opacity = axes;
      const month = drawn && latest >= 0 ? drawn[latest].month : "";
      pin.visible = sheet.visible && alerting && Boolean(month);
      if (pin.visible) {
        const i = Math.max(0, latest - (drawn!.length - count));
        const base = candles[i].now.high, top = Math.max(base, sheet.position.y) + 1.15;
        pin.position.set(left + i * step, 0, 0.95);
        stem.position.y = (base + top) / 2;
        stem.scale.y = Math.max(0.01, top - base);
        head.position.y = top;
        last.sprite.position.set(0, top + 0.62, 0);
        if (last.map.userData.month !== month) {
          last.map.userData.month = month;
          write(last.map, `Last: ${monthName(month)}`, "#fff", 52, "#0d1321");
        }
      }

      // Drag the sheet to move the price; drag anywhere else to turn the chart.
      const down = stage.pointer.down && chartTime;
      if (down && !wasDown) {
        dragging = alerting && Boolean(stage.pick([grab, knob]));
        grabbedX = stage.pointer.x;
        turnedFrom = turn;
      }
      if (down && dragging) {
        ray.setFromCamera(new THREE.Vector2(stage.pointer.nx, stage.pointer.ny), camera);
        if (ray.ray.intersectPlane(upright, spot)) {
          const value = toValue(THREE.MathUtils.clamp(spot.y, 0.3, FLOOR + HEIGHT + 0.3));
          live.current.onLevel(Math.round(value * 100) / 100);
        }
      } else if (down) turn = THREE.MathUtils.clamp(turnedFrom - (stage.pointer.x - grabbedX) * 0.004, -0.85, 0.85);
      if (!down) dragging = false;
      wasDown = down;
      if (!chartTime) turn = 0;
      renderer.domElement.style.cursor = dragging ? "ns-resize" : alerting && stage.pick([grab, knob]) ? "ns-resize" : chartTime && stage.pointer.over ? (down ? "grabbing" : "grab") : "";

      if (!stage.calm) {
        ingot.rotation.y = time * 0.6;
        ingot.position.y = 3.1 + Math.sin(time * 1.3) * 0.15;
        bell.rotation.z = Math.sin(time * 2.2) * 0.16 * Math.max(0, Math.sin(time * 0.55));
        goldScreen.position.y = 3.9 + Math.sin(time * 0.8) * 0.06;
        ipoScreen.position.y = 3.9 + Math.sin(time * 0.8 + 2) * 0.06;
      }

      const aside = along(PATH, p, eye, look);
      const tall = stage.size.tall;
      const fov = tall ? 50 : 32;
      if (camera.fov !== fov) camera.fov = fov;
      if (tall) {
        const wide = p < 0.62 ? 1.37 : p > 0.96 ? 1.7 : 1.25;
        eye.sub(look).multiplyScalar(wide).add(look);
        // Centre the chart, since there is no room beside it.
        if (p < 0.62) {
          eye.x += 0.6;
          look.x += 0.6;
        }
      }
      const around = turn * (1 - ease(range(p, 0.56, 0.62))) + (stage.calm ? 0 : stage.pointer.nx * 0.025);
      const x = eye.x - look.x, z = eye.z - look.z;
      eye.x = look.x + x * Math.cos(around) - z * Math.sin(around);
      eye.z = look.z + x * Math.sin(around) + z * Math.cos(around);
      camera.position.copy(eye);
      camera.lookAt(look);
      stage.shift.x = tall ? 0 : aside;
      stage.shift.y = tall ? (p > 0.17 && p < 0.6 ? 0.14 : 0.32) : p > 0.17 && p < 0.6 ? 0.06 : 0;
    },
  };
}
