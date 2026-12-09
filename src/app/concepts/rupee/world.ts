import * as THREE from "three";
import { along, clamp, ease, range, scrolled, type Key } from "../_three/path";
import { damp, paint, repaint, studio, type Stage, type World } from "../_three/stage";
import type { StageData } from "../_three/types";
import { money } from "@/lib/format";
import { quarters } from "./quarters";

export type RupeeLive = {
  code: string;
  grams: number;
  onProgress: (p: number) => void;
};

/** When each shape gives way to the next, along the scroll. */
const CHANGES: [number, number][] = [[0.1, 0.23], [0.4, 0.52], [0.62, 0.72], [0.82, 0.93]];

const PATH: Key[] = [
  { p: 0, eye: [0, 0.4, 19], look: [0, 0, 0], shift: 0.4 },
  { p: 0.1, eye: [2.5, 0.6, 19], look: [0, 0, 0], shift: 0.4 },
  { p: 0.25, eye: [-5, 4.5, 22], look: [0, 0.3, 0], shift: 0 },
  { p: 0.4, eye: [3, 3.5, 22.5], look: [0, 0.3, 0], shift: 0 },
  { p: 0.54, eye: [0, 10, 18.5], look: [0, 0, 0], shift: 0.42 },
  { p: 0.62, eye: [2, 9, 18], look: [0, 0, 0], shift: 0.42 },
  { p: 0.73, eye: [-2, -1, 20], look: [0, 0, 0], shift: 0.4 },
  { p: 0.82, eye: [2, 0, 20], look: [0, 0, 0], shift: 0.4 },
  { p: 0.95, eye: [0, 13, 21], look: [0, -0.5, 0], shift: 0 },
  { p: 1, eye: [0, 12, 22], look: [0, -0.5, 0], shift: 0 },
];

type Spot = { at: THREE.Vector3; turn: THREE.Quaternion; size: number };

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** A coin with a raised rim, lying flat, one unit in radius. */
function coin() {
  const edge: [number, number][] = [[0, -0.07], [0.76, -0.07], [0.84, -0.12], [0.98, -0.12], [1, -0.08], [1, 0.08], [0.98, 0.12], [0.84, 0.12], [0.76, 0.07], [0, 0.07]];
  const made = new THREE.LatheGeometry(edge.map(([x, y]) => new THREE.Vector2(x, y)), 22);
  // Lay the face picture flat across the coin.
  const position = made.getAttribute("position"), uv = made.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, 0.5 + position.getX(i) / 2, 0.5 - position.getZ(i) / 2);
  }
  return made;
}

export function buildRupee(stage: Stage, data: StageData, live: { current: RupeeLive }): World {
  const { scene, camera, renderer } = stage;
  const { funds } = data;
  const random = seeded(11);
  const count = stage.size.tall ? 1700 : 2600;

  scene.background = paint(512, 512, (pen, w) => {
    const glow = pen.createRadialGradient(w * 0.56, w * 0.46, 0, w * 0.5, w * 0.5, w * 0.75);
    glow.addColorStop(0, "#0d5a41");
    glow.addColorStop(0.5, "#06301f");
    glow.addColorStop(1, "#01100b");
    pen.fillStyle = glow;
    pen.fillRect(0, 0, w, w);
  });
  scene.environment = studio(renderer, 0x0b2b1e, [
    { color: 0xfff1cf, power: 4, at: [0, 8, 6], size: [10, 5] },
    { color: 0xffd98a, power: 2.6, at: [9, 1, 5], size: [2, 10] },
    { color: 0x9fffd6, power: 1.8, at: [-10, 2, 2], size: [2, 9] },
    { color: 0xffffff, power: 1.6, at: [-4, 3, 10], size: [3, 3] },
    { color: 0xc98a2a, power: 1, at: [0, -8, 4], size: [12, 8] },
  ]);

  const add = <T extends THREE.Object3D>(object: T, parent: THREE.Object3D = scene) => { parent.add(object); return object; };
  add(new THREE.HemisphereLight(0xdfffee, 0x1a1204, 0.5));
  const key = add(new THREE.DirectionalLight(0xfff0cc, 1.6));
  key.position.set(6, 9, 10);

  const face = paint(256, 256, (pen, w) => {
    pen.fillStyle = "#d9d9d9";
    pen.fillRect(0, 0, w, w);
    pen.strokeStyle = "#fff";
    pen.lineWidth = 7;
    pen.beginPath();
    pen.arc(w / 2, w / 2, w * 0.33, 0, Math.PI * 2);
    pen.stroke();
    pen.fillStyle = "#fff";
    pen.font = "800 124px system-ui";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText("₹", w / 2, w / 2 + 6);
  });
  const relief = face.clone();
  relief.colorSpace = THREE.NoColorSpace;
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, map: face, bumpMap: relief, bumpScale: 2.4, metalness: 1, roughness: 0.27 });
  const coins = add(new THREE.InstancedMesh(coin(), metal, count));
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coins.frustumCulled = false;
  const shades = [0xf6c452, 0xffd877, 0xe0a83a, 0xffe29a].map((c) => new THREE.Color(c));
  const mint = new THREE.Color(0x6dffc0);
  const own = Array.from({ length: count }, (_, i) => ({
    shade: shades[i % shades.length],
    delay: random(),
    spin: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
    lift: new THREE.Vector3((random() - 0.5) * 6, (random() - 0.2) * 5, (random() - 0.3) * 6),
    a: random(), b: random(), c: random(),
  }));
  own.forEach((c, i) => coins.setColorAt(i, c.shade));

  const blank = (): Spot => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion(), size: 0.1 });
  const euler = new THREE.Euler();
  const facing = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(euler.set(x, y, z));

  // Shape 1: a giant rupee sign, three coins deep.
  const sign: Spot[] = (() => {
    const w = 420, h = 560;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    pen.font = "800 600px system-ui";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText("₹", w / 2, h / 2 + 20);
    const pixels = pen.getImageData(0, 0, w, h).data;
    const inside = (x: number, y: number) => pixels[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 128;
    let filled = 0;
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) if (inside(x, y)) filled += 16;
    const layers = 3;
    const gap = Math.sqrt(filled / ((count * 0.92) / layers));
    const found: [number, number][] = [];
    for (let row = 0, y = gap / 2; y < h; y += gap * 0.9, row++) for (let x = (row % 2 ? gap : gap / 2); x < w; x += gap) if (inside(x, y)) found.push([x, y]);
    let top = h, bottom = 0;
    for (const [, y] of found) {
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    const scale = 9.3 / Math.max(1, bottom - top);
    return own.map((c, i) => {
      const spot = blank();
      if (i < found.length * layers) {
        const [x, y] = found[i % found.length];
        const layer = Math.floor(i / found.length);
        spot.at.set((x - w / 2) * scale, ((top + bottom) / 2 - y) * scale, (layer - 1) * 0.42);
        spot.turn = facing(Math.PI / 2 + (c.a - 0.5) * 0.5, 0, (c.b - 0.5) * 0.5);
        spot.size = gap * scale * 0.6;
      } else {
        // The leftovers drift around as sparkle.
        spot.at.set((c.a - 0.5) * 30, (c.b - 0.5) * 18, -4 - c.c * 14);
        spot.turn = facing(c.a * 6, c.b * 6, c.c * 6);
        spot.size = 0.09 + c.c * 0.12;
      }
      return spot;
    });
  })();

  // Shape 2: a stack for each quarter, as tall as the price was.
  const stacks: Spot[] = own.map(blank);
  const leading = new Array<boolean>(count).fill(false);
  const GAP = stage.size.tall ? 0.62 : 0.86, RADIUS = GAP * 0.42, BASE = -3.4, TALL = 6.5;
  const labels = Array.from({ length: 8 }, () => {
    const map = paint(320, 100, () => {});
    const sprite = add(new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false })));
    sprite.renderOrder = 3;
    sprite.scale.set(1.9, 0.59, 1);
    return { sprite, map };
  });
  const write = (map: THREE.CanvasTexture, text: string, colour: string) => repaint(map, (pen, w, h) => {
    pen.fillStyle = colour;
    pen.font = "700 56px system-ui";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(text, w / 2, h / 2);
  });
  let stacked = "";
  const restack = (code: string) => {
    stacked = code;
    const fund = funds.find((f) => f.code === code);
    const list = fund ? quarters(fund) : [];
    const best = Math.max(1, ...list.map((q) => q.value));
    const thick = RADIUS * 0.24;
    // Fit the tallest stack, and all the stacks together, into the coins there are.
    const total = list.reduce((sum, q) => sum + q.value / best, 0);
    const most = Math.min(Math.round(TALL / (thick * 1.12)), Math.floor((count * 0.9) / Math.max(1, total)));
    let i = 0;
    leading.fill(false);
    list.forEach((q, n) => {
      const high = Math.max(1, Math.round((q.value / best) * most));
      const x = (n - (list.length - 1) / 2) * GAP;
      for (let k = 0; k < high && i < count; k++, i++) {
        stacks[i].at.set(x + (own[i].a - 0.5) * 0.04, BASE + (k + 0.5) * (TALL / most), (own[i].b - 0.5) * 0.04);
        stacks[i].turn = facing(0, own[i].c * 6.28, 0);
        stacks[i].size = RADIUS;
        leading[i] = n === list.length - 1;
      }
    });
    // Whatever is left lies spilled around the stacks.
    for (; i < count; i++) {
      const c = own[i];
      stacks[i].at.set((c.a - 0.5) * 24, BASE + 0.03 + c.delay * 0.06, 1.2 + (c.b - 0.5) * 7);
      stacks[i].turn = facing((c.c - 0.5) * 0.25, c.c * 6.28, 0);
      stacks[i].size = RADIUS * 0.75;
    }
    let used = 0;
    list.forEach((q, n) => {
      if (q.quarter !== 1 || used >= labels.length - 1) return;
      write(labels[used].map, q.year, "#cfeede");
      labels[used].sprite.position.set((n - (list.length - 1) / 2) * GAP, BASE - 0.55, 0.8);
      used++;
    });
    labels.slice(used, -1).forEach((l) => write(l.map, "", "#000"));
    const latest = labels[labels.length - 1];
    const now = fund?.values[fund.values.length - 1];
    write(latest.map, now ? money(now, now < 100 ? 2 : 0) : "", "#6dffc0");
    if (list.length) latest.sprite.position.set(((list.length - 1) / 2) * GAP, BASE + (list[list.length - 1].value / best) * TALL + 0.65, 0.3);
  };

  // Shape 4: a listing bell, made of coins laid on its surface.
  const outline = [[0.15, 4.4], [1.2, 4.15], [2.05, 3.2], [2.35, 1.2], [2.7, -0.9], [3.6, -2.3], [4.3, -3], [4.45, -3.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(outline);
  const bell: Spot[] = (() => {
    const rings = stage.size.tall ? 22 : 28;
    const along = curve.getSpacedPoints(rings);
    const girth = along.reduce((sum, p) => sum + p.x, 0);
    const forBell = Math.floor(count * 0.82), forClapper = Math.floor(count * 0.08);
    const spots: Spot[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const step = curve.getLength() / rings;
    along.forEach((point, r) => {
      const around = Math.max(6, Math.round((point.x / girth) * forBell));
      const tangent = curve.getTangent(r / rings);
      for (let k = 0; k < around && spots.length < forBell; k++) {
        const a = ((k + (r % 2) / 2) / around) * Math.PI * 2;
        const normal = new THREE.Vector3(-tangent.y * Math.cos(a), tangent.x, -tangent.y * Math.sin(a)).normalize();
        spots.push({
          at: new THREE.Vector3(Math.cos(a) * point.x, point.y, Math.sin(a) * point.x),
          turn: new THREE.Quaternion().setFromUnitVectors(up, normal),
          size: Math.min(step * 0.66, 0.24),
        });
      }
    });
    for (let k = 0; k < forClapper; k++) {
      const c = own[spots.length];
      const dir = new THREE.Vector3(c.a - 0.5, c.b - 0.5, c.c - 0.5).normalize();
      spots.push({ at: dir.clone().multiplyScalar(0.85).add(new THREE.Vector3(0, -3.9, 0)), turn: new THREE.Quaternion().setFromUnitVectors(up, dir), size: 0.2 });
    }
    while (spots.length < count) {
      const c = own[spots.length];
      spots.push({ at: new THREE.Vector3((c.a - 0.5) * 28, (c.b - 0.5) * 18, -6 - c.c * 10), turn: facing(c.a * 6, c.b * 6, 0), size: 0.08 + c.c * 0.1 });
    }
    return spots;
  })();

  // The shapes that keep moving are worked out as they are drawn.
  const swing = new THREE.Quaternion(), forward = new THREE.Vector3(0, 0, 1);
  const pivot = new THREE.Vector3(0, 4.4, 0);
  const shape = (which: number, i: number, time: number, out: Spot) => {
    const c = own[i];
    if (which === 0) {
      out.at.copy(sign[i].at);
      out.at.y += Math.sin(time * 1.3 + c.a * 6.28) * 0.04;
      out.turn.copy(sign[i].turn);
      out.size = sign[i].size;
    } else if (which === 1) {
      out.at.copy(stacks[i].at);
      out.turn.copy(stacks[i].turn);
      out.size = stacks[i].size;
    } else if (which === 2) {
      // A whirl around the gold bar.
      const radius = 4.4 + c.a * c.a * 4.6;
      const angle = c.b * 6.28 + time * (1.5 / radius);
      out.at.set(Math.cos(angle) * radius, Math.sin(angle * 2 + c.c * 6.28) * 0.25 + (c.c - 0.5) * (radius * 0.2) - 0.8, Math.sin(angle) * radius);
      out.turn.setFromEuler(euler.set(time * (0.4 + c.c) + c.a * 6, -angle, c.b * 6));
      out.size = 0.11 + c.c * 0.07;
    } else if (which === 3) {
      swing.setFromAxisAngle(forward, i < count * 0.9 ? Math.sin(time * 2.1) * 0.13 * (0.35 + Math.max(0, Math.sin(time * 0.45))) : 0);
      out.at.copy(bell[i].at).sub(pivot).applyQuaternion(swing).add(pivot);
      out.turn.copy(swing).multiply(bell[i].turn);
      out.size = bell[i].size;
    } else {
      const arm = i % 4;
      const far = Math.pow(c.a, 0.7) * 13 + 0.6;
      const angle = (arm / 4) * 6.28 + far * 0.42 + (c.b - 0.5) * (2.4 / (1 + far * 0.35)) + time * 0.07;
      out.at.set(Math.cos(angle) * far, (c.c - 0.5) * 1.6 * Math.exp(-far / 7), Math.sin(angle) * far);
      out.turn.setFromEuler(euler.set((c.b - 0.5) * 1.2 + time * 0.3 * (c.c - 0.5), angle, (c.c - 0.5) * 1.2));
      out.size = 0.08 + c.c * 0.14;
    }
    return out;
  };

  // The gold bar at the middle of the whirl.
  const ingot = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.38, 0.34).lineTo(-0.38, 0.34).closePath();
  const bar = add(new THREE.Mesh(
    new THREE.ExtrudeGeometry(ingot, { depth: 1.7, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 4 }).center(),
    new THREE.MeshStandardMaterial({ color: 0xffd05a, metalness: 1, roughness: 0.24, emissive: 0x6a4200 }),
  ));
  const stamp = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 1.56),
    new THREE.MeshStandardMaterial({
      map: paint(360, 780, (pen, w, h) => {
        pen.clearRect(0, 0, w, h);
        pen.strokeStyle = pen.fillStyle = "rgba(92,58,0,.88)";
        pen.lineWidth = 9;
        pen.strokeRect(34, 60, w - 68, h - 120);
        pen.textAlign = "center";
        pen.font = "800 100px system-ui";
        pen.fillText("999.9", w / 2, h / 2 - 40);
        pen.font = "700 42px system-ui";
        pen.fillText("FINE GOLD", w / 2, h / 2 + 50);
        pen.font = "700 130px system-ui";
        pen.fillText("₹", w / 2, h / 2 + 240);
      }),
      transparent: true, metalness: 0.8, roughness: 0.35,
    }),
  );
  stamp.rotation.x = -Math.PI / 2;
  stamp.position.y = 0.222;
  bar.add(stamp);

  const lamp = add(new THREE.PointLight(0xffe6ae, 0, 18, 1.5));
  lamp.position.set(2.5, 4.5, 5);

  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  const a = blank(), b = blank(), dummy = new THREE.Object3D(), twist = new THREE.Quaternion();
  const ray = new THREE.Raycaster(), wall = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), finger = new THREE.Vector3(), push = new THREE.Vector3();
  const colour = new THREE.Color();
  const shown = own.map(blank);
  let p = 0, age = 0, started = false, grams = live.current.grams, reach = 0, tinted = "";

  return {
    update(time, dt) {
      const goal = scrolled();
      p = !started || stage.calm ? goal : damp(p, goal, dt, 0.008);
      live.current.onProgress(p);
      age += dt;
      if (live.current.code !== stacked) restack(live.current.code);

      let from = 0, mix = 0;
      CHANGES.forEach(([start, end], i) => {
        if (p >= end) from = i + 1;
        else if (p > start) {
          from = i;
          mix = range(p, start, end);
        }
      });
      const weight = (k: number) => (from === k ? 1 - mix : 0) + (from + 1 === k ? mix : 0);
      const clock = stage.calm ? 0 : time;
      const intro = stage.calm ? 1 : clamp(age / 2.6);

      // The pointer brushes coins aside.
      const touching = stage.pointer.over && !stage.calm && weight(1) < 0.5;
      reach = damp(reach, touching ? 1 : 0, dt, 0.01);
      ray.setFromCamera(new THREE.Vector2(stage.pointer.nx, stage.pointer.ny), camera);
      ray.ray.intersectPlane(wall, finger);

      // The latest quarter is picked out in mint.
      const tint = `${stacked}:${Math.round(weight(1) * 20)}`;
      if (tint !== tinted) {
        tinted = tint;
        own.forEach((c, i) => coins.setColorAt(i, leading[i] ? colour.copy(c.shade).lerp(mint, weight(1)) : c.shade));
        coins.instanceColor!.needsUpdate = true;
      }

      for (let i = 0; i < count; i++) {
        const c = own[i];
        shape(from, i, clock, a);
        let arc = 0;
        if (mix > 0) {
          shape(from + 1, i, clock, b);
          const t = ease(clamp((mix - c.delay * 0.4) / 0.6));
          a.at.lerp(b.at, t);
          a.turn.slerp(b.turn, t);
          a.size += (b.size - a.size) * t;
          arc = Math.sin(t * Math.PI);
        }
        if (arc) {
          a.at.addScaledVector(c.lift, arc * 0.55);
          a.turn.multiply(twist.setFromAxisAngle(c.spin, arc * 5));
        }
        // On arrival the coins rain into place.
        if (intro < 1) {
          const t = ease(clamp((intro - c.delay * 0.45) / 0.55));
          a.at.y += (1 - t) * (9 + c.a * 14);
          a.at.x += (1 - t) * (c.b - 0.5) * 8;
          a.turn.multiply(twist.setFromAxisAngle(c.spin, (1 - t) * 9));
        }
        if (reach > 0.01) {
          push.copy(a.at).sub(finger);
          const near = Math.hypot(push.x, push.y);
          if (near < 1.7) {
            const force = (1 - near / 1.7) * reach;
            a.at.x += (push.x / (near || 1)) * force * 1.1;
            a.at.y += (push.y / (near || 1)) * force * 1.1;
            a.at.z += force * 1.6;
            a.turn.multiply(twist.setFromAxisAngle(c.spin, force * 3));
          }
        }
        // Ease toward the target, so a change of fund flows instead of jumping.
        const now = shown[i];
        if (!started || stage.calm) {
          now.at.copy(a.at);
          now.turn.copy(a.turn);
          now.size = a.size;
        } else {
          const k = 1 - Math.pow(0.00002, dt);
          now.at.lerp(a.at, k);
          now.turn.slerp(a.turn, k);
          now.size += (a.size - now.size) * k;
        }
        dummy.position.copy(now.at);
        dummy.quaternion.copy(now.turn);
        dummy.scale.setScalar(now.size);
        dummy.updateMatrix();
        coins.setMatrixAt(i, dummy.matrix);
      }
      coins.instanceMatrix.needsUpdate = true;

      grams = damp(grams, live.current.grams, dt, 0.003);
      const present = ease(weight(2));
      bar.visible = present > 0.02;
      bar.scale.setScalar(present * (1.7 + Math.cbrt(grams / 1000) * 1.5));
      bar.rotation.set(0.35, stage.calm ? 0.6 : time * 0.5, 0);
      bar.position.y = 0.5 + (stage.calm ? 0 : Math.sin(time * 1.1) * 0.2);
      lamp.intensity = present * 60;
      const seen = ease(range(weight(1), 0.7, 1));
      for (const { sprite } of labels) {
        sprite.material.opacity = seen;
        sprite.visible = seen > 0.01;
      }

      const aside = along(PATH, p, eye, look);
      const tall = stage.size.tall;
      const fov = tall ? 52 : 35;
      if (camera.fov !== fov) camera.fov = fov;
      if (tall) eye.sub(look).multiplyScalar(1 + weight(0) * 0.3 + weight(1) * 0.42 + weight(2) * 0.42 + weight(3) * 0.4 + weight(4) * 0.5).add(look);
      if (!stage.calm) {
        eye.x += stage.pointer.nx * 0.8;
        eye.y += stage.pointer.ny * 0.5;
      }
      camera.position.copy(eye);
      camera.lookAt(look);
      stage.shift.x = tall ? 0 : aside;
      stage.shift.y = tall ? 0.3 - weight(1) * 0.2 - weight(4) * 0.1 : weight(1) * 0.13;
      started = true;
    },
  };
}
