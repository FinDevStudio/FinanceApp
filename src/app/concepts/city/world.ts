import * as THREE from "three";
import { along, ease, range, scrolled, type Key } from "../_three/path";
import { damp, paint, studio, type Stage, type World } from "../_three/stage";
import { signed, type StageData } from "../_three/types";
import { money } from "@/lib/format";

export type CityLive = {
  /** Which return the towers stand for. */
  years: 1 | 5;
  selected: number;
  onProgress: (p: number) => void;
  onPick: (index: number) => void;
};

const GAIN = 0x2ef2a0, LOSS = 0xff5d73, GOLD = 0xffc14d;
const SPACE = 4.6;
const EXCHANGE = new THREE.Vector3(27, 0, 3);
const SITE = new THREE.Vector3(-27, 0, 3);

const PATH: Key[] = [
  { p: 0, eye: [31, 13, 42], look: [0, 8, 0], shift: 0.36 },
  { p: 0.13, eye: [20, 14, 42], look: [0, 8.4, 0], shift: 0.3 },
  { p: 0.25, eye: [0, 16, 42], look: [0, 8.6, -1], shift: 0 },
  { p: 0.43, eye: [0, 15, 41], look: [0, 8.6, -1], shift: 0 },
  { p: 0.55, eye: [2.3, 1.7, 21], look: [1.2, 8, -4], shift: 0.2 },
  { p: 0.62, eye: [2.3, 2.1, 13], look: [0.6, 9, -8], shift: 0.2 },
  { p: 0.71, eye: [36, 10, 24], look: [27, 6.4, 3], shift: 0.36 },
  { p: 0.78, eye: [31, 9, 26], look: [27, 6.4, 3], shift: 0.36 },
  { p: 0.85, eye: [-37, 11, 26], look: [-27, 6, 3], shift: 0.36 },
  { p: 0.92, eye: [-31, 12, 28], look: [-27, 6, 3], shift: 0.36 },
  { p: 1, eye: [0, 42, 62], look: [0, 0, -2], shift: 0 },
];

/** Repeatable randomness, so the city is the same on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function windows(random: () => number, lit: number) {
  const made = paint(128, 256, (pen, w, h) => {
    pen.fillStyle = "#04070f";
    pen.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 8; x++) {
        pen.fillStyle = random() < lit ? `rgba(255,255,255,${0.35 + random() * 0.65})` : "rgba(120,150,220,.07)";
        pen.fillRect(x * 16 + 3, y * 16 + 4, 10, 8);
      }
    }
  });
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  return made;
}

/** A floating name card that always faces the viewer. */
function sign(title: string, value: string, accent: string, width = 4.2) {
  const map = paint(512, 224, (pen, w, h) => {
    pen.fillStyle = "rgba(4,9,24,.86)";
    pen.beginPath();
    pen.roundRect(6, 6, w - 12, h - 12, 28);
    pen.fill();
    pen.strokeStyle = accent;
    pen.lineWidth = 5;
    pen.stroke();
    pen.textAlign = "center";
    pen.fillStyle = "#e8f1ff";
    let size = 46;
    do pen.font = `600 ${size--}px system-ui`;
    while (pen.measureText(title).width > w - 52 && size > 24);
    pen.fillText(title, w / 2, 82);
    pen.fillStyle = accent;
    pen.font = "800 86px system-ui";
    pen.fillText(value, w / 2, 182);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(width, (width * 224) / 512, 1);
  sprite.center.set(0.5, 0);
  return sprite;
}

export function buildCity(stage: Stage, data: StageData, live: { current: CityLive }): World {
  const { scene, camera, renderer } = stage;
  const { funds, gold, ipos } = data;
  const random = seeded(7);

  const sky = paint(8, 512, (pen, w, h) => {
    const fall = pen.createLinearGradient(0, 0, 0, h);
    fall.addColorStop(0, "#010309");
    fall.addColorStop(0.45, "#071236");
    fall.addColorStop(0.75, "#16285f");
    fall.addColorStop(1, "#0a1330");
    pen.fillStyle = fall;
    pen.fillRect(0, 0, w, h);
  });
  scene.background = sky;
  scene.fog = new THREE.FogExp2(0x0b1740, 0.0075);
  scene.environment = studio(renderer, 0x07102a, [
    { color: 0x39d5ff, power: 2.4, at: [-10, 3, 4], size: [2, 10] },
    { color: 0x7b6cff, power: 2, at: [10, 4, -2], size: [2, 10] },
    { color: 0x9fb8ff, power: 1.2, at: [0, 10, 0], size: [10, 10] },
    { color: 0xff9a5a, power: 0.8, at: [0, -2, 10], size: [12, 2] },
  ]);

  const add = <T extends THREE.Object3D>(object: T, parent: THREE.Object3D = scene) => { parent.add(object); return object; };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    return add(made, parent);
  };
  const glow = (color: number, strength = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

  add(new THREE.HemisphereLight(0x4a6cc8, 0x05060e, 1));
  const moonlight = add(new THREE.DirectionalLight(0xa8c4ff, 1.4));
  moonlight.position.set(-30, 40, 18);

  // How the fund towers are laid out. The biggest gain goes to the middle of the back row.
  const columns = stage.size.tall ? 4 : 5;
  const rows = Math.max(1, Math.ceil(funds.length / columns));
  const outward = columns === 5 ? [2, 1, 3, 0, 4] : [1, 2, 0, 3];
  const slot = (rank: number) => new THREE.Vector3(
    (outward[rank % columns] - (columns - 1) / 2) * SPACE,
    0,
    (Math.floor(rank / columns) - (rows - 1) / 2) * SPACE,
  );
  const lane = (k: number, count: number) => (k - (count - 1) / 2 + 0.5) * SPACE;

  // Ground with its grid of streets.
  const extent = 150;
  const streets = paint(2048, 2048, (pen, w) => {
    const px = (v: number) => ((v + extent / 2) / extent) * w;
    pen.fillStyle = "#050a1a";
    pen.fillRect(0, 0, w, w);
    for (let k = -18; k < 18; k++) {
      for (const [at, upright] of [[lane(k, columns), true], [lane(k, rows), false]] as const) {
        pen.fillStyle = "#0b1532";
        if (upright) pen.fillRect(px(at) - 12, 0, 24, w);
        else pen.fillRect(0, px(at) - 12, w, 24);
        pen.fillStyle = "rgba(57,213,255,.28)";
        if (upright) pen.fillRect(px(at) - 1, 0, 2, w);
        else pen.fillRect(0, px(at) - 1, w, 2);
      }
    }
  });
  mesh(new THREE.PlaneGeometry(extent, extent), new THREE.MeshStandardMaterial({ map: streets, metalness: 0.5, roughness: 0.42 })).rotation.x = -Math.PI / 2;

  // The fund towers.
  const patterns = [windows(random, 0.55), windows(random, 0.68), windows(random, 0.42)];
  const ranks = (years: 1 | 5) => {
    const value = (i: number) => (years === 1 ? funds[i].y1 : funds[i].y5);
    const order = funds.map((_, i) => i).sort((a, b) => value(b) - value(a));
    return funds.map((_, i) => order.indexOf(i));
  };
  const heightOf = (i: number, years: 1 | 5) => {
    const value = years === 1 ? funds[i].y1 : funds[i].y5;
    const best = Math.max(1, ...funds.map((f) => (years === 1 ? f.y1 : f.y5)));
    return value <= 0 ? 0.9 : 0.9 + (value / best) * 14;
  };

  const roof = new THREE.MeshStandardMaterial({ color: 0x142450, metalness: 0.8, roughness: 0.35 });
  const towers = funds.map((fund, i) => {
    const group = add(new THREE.Group());
    group.position.copy(slot(ranks(live.current.years)[i]));
    const map = patterns[i % patterns.length].clone();
    const side = new THREE.MeshStandardMaterial({ color: 0x14264f, metalness: 0.75, roughness: 0.22, emissive: GAIN, emissiveMap: map, emissiveIntensity: 0.7 });
    const body = mesh(unit, [side, side, roof, roof, side, side], 0, 0, 0, group);
    body.userData.index = i;
    const crown = mesh(new THREE.BoxGeometry(2.62, 0.14, 2.62), glow(GAIN, 1.2), 0, 0, 0, group);
    const cap = mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), roof, 0, 0, 0, group);
    const signs = ([1, 5] as const).map((years) => {
      const value = years === 1 ? fund.y1 : fund.y5;
      return add(sign(fund.name, signed(value), value < 0 ? "#ff7387" : "#4dffb4", 4.1), group);
    });
    return { group, body, side, map, crown, cap, signs, height: 0.3 };
  });
  const pickable = towers.map((t) => t.body);

  // Everyone else's buildings.
  const clear = (x: number, z: number) =>
    (Math.abs(x) < (columns * SPACE) / 2 + 1 && Math.abs(z) < (rows * SPACE) / 2 + 1) ||
    Math.hypot(x - EXCHANGE.x, z - EXCHANGE.z) < 9 || Math.hypot(x - SITE.x, z - SITE.z) < 9;
  const heights = [1.4, 3, 5.4];
  const lots: THREE.Matrix4[][] = heights.map(() => []);
  const odd = (n: number) => (n % 2 ? 0 : SPACE / 2);
  for (let ix = -15; ix <= 15; ix++) {
    for (let iz = -15; iz <= 12; iz++) {
      const x = ix * SPACE + odd(columns), z = iz * SPACE + odd(rows);
      if (clear(x, z) || Math.hypot(x, z) > 68 || random() < 0.16) continue;
      // Anything between the camera and the towers stays low.
      const kind = z > 8 ? 0 : z < -14 ? Math.floor(random() * 3) : Math.floor(random() * 2);
      const wide = 1.5 + random() * 1.2;
      lots[kind].push(new THREE.Matrix4().compose(
        new THREE.Vector3(x + (random() - 0.5), 0, z + (random() - 0.5)),
        new THREE.Quaternion(),
        new THREE.Vector3(wide, heights[kind] * (0.65 + random() * 0.7), wide),
      ));
    }
  }
  lots.forEach((list, kind) => {
    const map = patterns[(kind + 1) % patterns.length].clone();
    map.repeat.set(1, heights[kind] / 4.8);
    const side = new THREE.MeshStandardMaterial({ color: 0x0e1a3a, metalness: 0.6, roughness: 0.4, emissive: kind === 2 ? 0x7d9bff : 0xffa95c, emissiveMap: map, emissiveIntensity: 0.55 });
    const top = new THREE.MeshStandardMaterial({ color: 0x101d40, metalness: 0.5, roughness: 0.6 });
    const block = add(new THREE.InstancedMesh(unit, [side, side, top, top, side, side], list.length));
    list.forEach((matrix, i) => block.setMatrixAt(i, matrix));
  });

  // Traffic.
  const cars = Array.from({ length: 260 }, (_, i) => {
    const upright = i % 2 === 0;
    const forward = random() > 0.5 ? 1 : -1;
    const at = lane(Math.floor(random() * 12) - 6, upright ? columns : rows) + forward * 0.38;
    return { upright, forward, at, start: random() * 90, speed: 3 + random() * 6 };
  });
  const streak = new THREE.BoxGeometry(0.09, 0.07, 1.15);
  const traffic = add(new THREE.InstancedMesh(streak, new THREE.MeshBasicMaterial(), cars.length));
  traffic.frustumCulled = false;
  cars.forEach((car, i) => traffic.setColorAt(i, new THREE.Color(car.forward > 0 ? 0xfff0cc : 0xff3b52).multiplyScalar(1.5)));
  const placed = new THREE.Object3D();

  // The gold exchange.
  const exchange = add(new THREE.Group());
  exchange.position.copy(EXCHANGE);
  const gilt = new THREE.MeshStandardMaterial({ color: 0xf0b545, metalness: 1, roughness: 0.28, emissive: 0x2a1800 });
  const marble = new THREE.MeshStandardMaterial({ color: 0x24305a, metalness: 0.5, roughness: 0.3 });
  mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.7, 64), marble, 0, 0.35, 0, exchange);
  mesh(new THREE.CylinderGeometry(3.2, 3.2, 3, 48), new THREE.MeshStandardMaterial({ color: 0x1a1406, emissive: 0xffb23f, emissiveIntensity: 0.5, emissiveMap: patterns[1], metalness: 0.4, roughness: 0.4 }), 0, 2.2, 0, exchange);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    mesh(new THREE.CylinderGeometry(0.17, 0.2, 3.1, 16), gilt, Math.cos(a) * 4.3, 2.25, Math.sin(a) * 4.3, exchange);
  }
  mesh(new THREE.CylinderGeometry(4.75, 4.75, 0.4, 64), gilt, 0, 4, 0, exchange);
  mesh(new THREE.SphereGeometry(3.1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), gilt, 0, 4.1, 0, exchange).scale.y = 0.55;

  const words = funds.map((f) => ({ name: f.name, value: signed(f.y1), down: f.y1 < 0 }));
  const tape = paint(4096, 112, (pen, w, h) => {
    pen.fillStyle = "#050a1a";
    pen.fillRect(0, 0, w, h);
    pen.font = "700 56px system-ui";
    pen.textBaseline = "middle";
    let x = 20;
    for (let i = 0; x < w - 120 && words.length; i++) {
      const item = words[i % words.length];
      if (x + pen.measureText(`${item.name} ${item.value}`).width > w - 20) break;
      pen.fillStyle = "#dce8ff";
      pen.fillText(item.name, x, h / 2);
      x += pen.measureText(item.name).width + 20;
      pen.fillStyle = item.down ? "#ff6b7f" : "#3dffab";
      pen.fillText(item.value, x, h / 2);
      x += pen.measureText(item.value).width + 70;
    }
  });
  tape.wrapS = THREE.RepeatWrapping;
  const band = new THREE.CylinderGeometry(5.9, 5.9, 0.85, 96, 1, true);
  mesh(band, new THREE.MeshBasicMaterial({ map: tape }), 0, 5, 0, exchange);
  // The far side of the ring is seen from inside, where the words would read backwards.
  mesh(band, new THREE.MeshBasicMaterial({ color: 0x0b1634, side: THREE.BackSide }), 0, 5, 0, exchange);

  const outline = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.4, 0.3).lineTo(-0.4, 0.3).closePath();
  const ingot = new THREE.ExtrudeGeometry(outline, { depth: 1.55, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }).center();
  const bar = mesh(ingot, new THREE.MeshStandardMaterial({ color: 0xffd267, metalness: 1, roughness: 0.3, emissive: 0x6b4300 }), 0, 8.2, 0, exchange);
  bar.scale.setScalar(2.2);
  const beam = mesh(new THREE.CylinderGeometry(1.5, 0.5, 7, 32, 1, true), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 8, 0, exchange);
  const lamp = add(new THREE.PointLight(GOLD, 45, 24, 1.7), exchange);
  lamp.position.set(4, 8.5, 7);
  if (gold) {
    const price = add(sign("24 carat gold, one gram", money(gold.price24, 0), "#ffc95c", 5.2), exchange);
    price.position.y = 9.7;
  }

  // The construction site: one unfinished tower for each IPO on the way.
  const site = add(new THREE.Group());
  site.position.copy(SITE);
  const concrete = new THREE.MeshStandardMaterial({ color: 0x34406e, metalness: 0.4, roughness: 0.6 });
  const crane = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0x7a4800, metalness: 0.4, roughness: 0.5 });
  const frameGlow = new THREE.LineBasicMaterial({ color: 0x39d5ff });
  const jibs = [-5.2, 0, 5.2].map((x, n) => {
    const floors = [5, 7, 4][n];
    const z = n === 1 ? -2.5 : 1.5;
    for (let f = 0; f <= floors; f++) mesh(new THREE.BoxGeometry(3, 0.13, 3), concrete, x, f * 1.05 + 0.06, z, site);
    for (const dx of [-1.4, 0, 1.4]) for (const dz of [-1.4, 1.4]) mesh(unit, concrete, x + dx, 0, z + dz, site).scale.set(0.13, floors * 1.05 + (dx ? 0.9 : 0.2), 0.13);
    const planned = add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(3, 2.4, 3)), frameGlow), site);
    planned.position.set(x, floors * 1.05 + 1.3, z);
    for (let f = 0; f < floors; f++) mesh(new THREE.SphereGeometry(0.08, 8, 8), glow(0xffd27a, 2.2), x - 1.3 + random() * 2.6, f * 1.05 + 0.75, z + 1.2, site);
    if (ipos[n]) {
      const card = add(sign(ipos[n].name.replace(/ (Limited|Ltd\.?)$/i, ""), ipos[n].note.replace(/^Open, /, "").replace(/^./, (c) => c.toUpperCase()), "#63e0ff", 4.6), site);
      card.position.set(x, floors * 1.05 + 2.9, z);
    }
    const tall = floors * 1.05 + 4.6;
    mesh(unit, crane, x + 2.1, 0, z - 1.4, site).scale.set(0.24, tall, 0.24);
    const jib = add(new THREE.Group(), site);
    jib.position.set(x + 2.1, tall, z - 1.4);
    mesh(new THREE.BoxGeometry(6, 0.18, 0.18), crane, -1.8, 0, 0, jib);
    mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), concrete, 1.3, 0, 0, jib);
    mesh(new THREE.BoxGeometry(0.03, 1.6, 0.03), concrete, -3.6, -0.8, 0, jib);
    mesh(new THREE.BoxGeometry(1.3, 0.14, 0.2), crane, -3.6, -1.65, 0, jib);
    mesh(new THREE.SphereGeometry(0.12, 10, 10), glow(LOSS, 3), 0, 0.3, 0, jib);
    return jib;
  });
  const floodlight = add(new THREE.PointLight(0x7fd8ff, 90, 22, 1.7), site);
  floodlight.position.set(2, 8, 7);

  // Sky.
  const stars = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const around = random() * Math.PI * 2, up = 0.08 + random() * 1.2;
    stars.set([Math.cos(around) * Math.cos(up) * 190, Math.sin(up) * 190, Math.sin(around) * Math.cos(up) * 190], i * 3);
  }
  add(new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(stars, 3)), new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.4, sizeAttenuation: false, fog: false })));
  mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe9ff).multiplyScalar(1.2), fog: false }), -72, 41, -150);

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), to = new THREE.Vector3();
  let p = 0, started = false, hovered = -1;
  let years = live.current.years, before = live.current.years, since = 99, clock = 0;
  const aimed = () => (p > 0.17 && p < 0.49 ? stage.pick(pickable) : null);
  stage.onClick(() => {
    const hit = aimed();
    if (hit) live.current.onPick(hit.object.userData.index as number);
  });

  return {
    update(time, dt) {
      const goal = scrolled();
      p = !started || stage.calm ? goal : damp(p, goal, dt, 0.006);
      live.current.onProgress(p);

      // Changing between one and five years: towers sink, trade places, then rise again.
      if (live.current.years !== years) {
        before = years;
        years = live.current.years;
        since = 0;
      }
      since += dt;
      const sinking = !stage.calm && since < 0.5;
      const place = ranks(!stage.calm && since < 0.45 ? before : years);
      const rise = started ? 1 : 0;
      clock += dt;

      const hit = aimed();
      hovered = hit ? (hit.object.userData.index as number) : -1;
      renderer.domElement.style.cursor = hovered >= 0 ? "pointer" : "";
      const labels = ease(range(p, 0.15, 0.22)) * (1 - ease(range(p, 0.45, 0.5)));

      towers.forEach((tower, i) => {
        const value = years === 1 ? funds[i].y1 : funds[i].y5;
        // On arrival the towers grow one after another.
        const grown = stage.calm || clock > 0.15 + i * 0.07;
        const target = sinking || !grown ? 0.3 : heightOf(i, years);
        tower.height = stage.calm ? target : damp(tower.height, target, dt, 0.006);
        to.copy(slot(place[i]));
        if (stage.calm || !rise) tower.group.position.copy(to);
        else {
          tower.group.position.x = damp(tower.group.position.x, to.x, dt, 0.0005);
          tower.group.position.z = damp(tower.group.position.z, to.z, dt, 0.0005);
        }
        const h = tower.height;
        tower.body.scale.set(2.5, h, 2.5);
        tower.map.repeat.set(1, h / 4.8);
        tower.crown.position.y = h;
        tower.cap.position.y = h + 0.3;
        const colour = value < 0 ? LOSS : GAIN;
        tower.side.emissive.setHex(colour);
        (tower.crown.material as THREE.MeshBasicMaterial).color.setHex(colour).multiplyScalar(i === hovered || i === live.current.selected ? 2.6 : 1.1);
        const picked = i === live.current.selected || i === hovered;
        tower.side.emissiveIntensity = damp(tower.side.emissiveIntensity, picked ? 1.5 : 0.62, dt, 0.001);
        tower.signs.forEach((card, n) => {
          const mine = (n === 0 ? 1 : 5) === years;
          card.visible = mine && (labels > 0.01 || picked);
          if (!card.visible) return;
          card.position.y = h + 0.75;
          card.material.opacity = picked ? 1 : labels;
          const grow = picked ? 1.35 : 1;
          card.scale.set(4.1 * grow, (4.1 * grow * 224) / 512, 1);
          card.material.depthTest = !picked;
          card.renderOrder = picked ? 2 : 1;
        });
      });

      cars.forEach((car, i) => {
        const travel = ((car.start + (stage.calm ? 0 : time) * car.speed) % 90) - 45;
        const along = travel * car.forward;
        placed.position.set(car.upright ? car.at : along, 0.09, car.upright ? along : car.at);
        placed.rotation.y = car.upright ? 0 : Math.PI / 2;
        placed.updateMatrix();
        traffic.setMatrixAt(i, placed.matrix);
      });
      traffic.instanceMatrix.needsUpdate = true;

      if (!stage.calm) {
        tape.offset.x = time * 0.02;
        bar.rotation.y = time * 0.5;
        bar.position.y = 7.7 + Math.sin(time * 1.2) * 0.18;
        beam.rotation.y = time * 0.2;
        jibs.forEach((jib, i) => (jib.rotation.y = Math.sin(time * 0.22 + i * 2.1) * 0.9 + (i - 1) * 0.4));
      }

      const aside = along(PATH, p, eye, look);
      const tall = stage.size.tall;
      const fov = tall ? 56 : 36;
      if (camera.fov !== fov) camera.fov = fov;
      if (tall) {
        // A phone is narrow, so stand further back along the same line of sight.
        const street = range(p, 0.46, 0.55) * (1 - range(p, 0.62, 0.68));
        const wide = 1 + (1 - street) * (p > 0.95 ? 0.75 : p > 0.15 && p < 0.5 ? 0.04 : 0.45);
        eye.sub(look).multiplyScalar(wide).add(look);
        // Look down more steeply over the skyline, so the rows of name cards do not pile up.
        eye.y += 21 * range(p, 0.12, 0.24) * (1 - range(p, 0.44, 0.52));
      }
      if (!stage.calm) {
        const turn = (1 - range(p, 0.1, 0.22)) * Math.sin(time * 0.12) * 0.22;
        const x = eye.x - look.x, z = eye.z - look.z;
        eye.x = look.x + x * Math.cos(turn) - z * Math.sin(turn);
        eye.z = look.z + x * Math.sin(turn) + z * Math.cos(turn);
        eye.x += stage.pointer.nx * 0.9;
        eye.y += stage.pointer.ny * 0.4;
      }
      camera.position.copy(eye);
      camera.lookAt(look);
      stage.shift.x = tall ? 0 : aside;
      stage.shift.y = tall ? (p > 0.15 && p < 0.5 ? -0.06 : 0.3) : 0;
      started = true;
    },
  };
}
