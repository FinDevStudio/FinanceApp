/** Turns a fund's daily prices into a tree. Pure maths: no WebGL and no React. */

export type History = {
  dates: string[];
  values: number[];
  /** Highest price before the first date. */
  high: number;
  /** Day kinds worked out beforehand, for a history that has been thinned. */
  kinds?: Day["kind"][];
};
/** kind: 0 near its high, 1 a new high, 2 five to ten percent below, 3 further below. */
export type Day = { kind: 0 | 1 | 2 | 3; drop: number; change: number };
export type Plant = {
  /** 12 numbers a branch: start, radius, end, radius, birth, distance from root, length, group. */
  branches: Float32Array;
  /** 16 numbers a leaf: place, size, hanging place, birth, facing, kind, seed, shade, group, day. */
  leaves: Float32Array;
  /** Where each day's cluster sits: x, y, z. */
  sprigs: Float32Array;
  /** How far up the trunk and limbs the opening sprout reaches. */
  reach: number;
};

/** The last day's leaves appear at this point of the growth clock, so all are open at 1. */
export const GROWN = 0.96;

export function readDays({ values, high, kinds }: History): Day[] {
  let peak = high;
  return values.map((value, i) => {
    const record = value >= peak;
    peak = Math.max(peak, value);
    const drop = 1 - value / peak;
    return { kind: kinds?.[i] ?? (record ? 1 : drop < 0.05 ? 0 : drop < 0.1 ? 2 : 3), drop, change: i ? (value / values[i - 1] - 1) * 100 : 0 };
  });
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Node = { x: number; y: number; z: number; parent: number; path: number; kids: number; tips: number; born: number };

/** Space colonisation: branches creep towards points scattered through the crown, as real ones seek light. */
function skeleton(rand: () => number, attractors: number, step: number) {
  const nodes: Node[] = [];
  const add = (x: number, y: number, z: number, parent: number) => {
    const from = nodes[parent];
    nodes.push({ x, y, z, parent, path: from ? from.path + Math.hypot(x - from.x, y - from.y, z - from.z) : 0, kids: 0, tips: 0, born: Infinity });
    if (from) from.kids++;
    return nodes.length - 1;
  };
  let tip = add(0, 0, 0, -1);
  const lean = rand() - 0.5, bow = rand() * 6;
  for (let y = step; y <= 1.05; y += step) tip = add(Math.sin(y * 2.6 + bow) * 0.08 + lean * y * 0.14, y, Math.cos(y * 2 + bow) * 0.04, tip);

  const points: { x: number; y: number; z: number; near: number; dist: number; used: boolean }[] = [];
  while (points.length < attractors) {
    const x = rand() * 2 - 1, y = rand() * 2 - 1, z = rand() * 2 - 1;
    const d = x * x + y * y + z * z;
    if (d > 1 || d < 0.08) continue;
    // A wide, flat-topped crown that droops at the edges, like a gulmohar.
    points.push({ x: x * 2.2, y: 2.35 + y * (y < 0 ? 0.45 : 0.9) - x * x * 0.45, z: z * 1.35, near: 0, dist: Infinity, used: false });
  }
  const offer = (i: number) => {
    const n = nodes[i];
    for (const p of points) {
      if (p.used) continue;
      const d = (p.x - n.x) ** 2 + (p.y - n.y) ** 2 + (p.z - n.z) ** 2;
      if (d < p.dist) { p.dist = d; p.near = i; }
    }
  };
  nodes.forEach((_, i) => offer(i));

  const reach = step * 12, close = step * 2;
  for (let round = 0; round < 170; round++) {
    const pull = new Map<number, [number, number, number]>();
    let left = 0;
    for (const p of points) {
      if (p.used) continue;
      left++;
      if (p.dist > reach * reach || nodes[p.near].kids >= 3) continue;
      const from = nodes[p.near], length = Math.sqrt(p.dist) || 1;
      const sum = pull.get(p.near) ?? [0, 0, 0];
      sum[0] += (p.x - from.x) / length; sum[1] += (p.y - from.y) / length; sum[2] += (p.z - from.z) / length;
      pull.set(p.near, sum);
    }
    if (!left) break;
    if (!pull.size) {
      if (nodes[tip].y > 2.2) break;
      tip = add(nodes[tip].x, nodes[tip].y + step, nodes[tip].z, tip);
      offer(tip);
      continue;
    }
    for (const [i, [px, py, pz]] of pull) {
      const from = nodes[i], length = Math.hypot(px, py, pz) || 1;
      const dx = px / length + (rand() - 0.5) * 0.55, dy = py / length + 0.14 + (rand() - 0.5) * 0.45, dz = pz / length + (rand() - 0.5) * 0.55;
      const l = Math.hypot(dx, dy, dz);
      offer(add(from.x + (dx / l) * step, from.y + (dy / l) * step, from.z + (dz / l) * step, i));
    }
    for (const p of points) if (p.dist < close * close) p.used = true;
  }
  // Count the twigs each branch carries; thicker branches carry more.
  for (let i = nodes.length - 1; i > 0; i--) {
    if (!nodes[i].kids) nodes[i].tips = 1;
    nodes[nodes[i].parent].tips += nodes[i].tips;
  }
  return nodes;
}

type Options = { seed: number; group: number; scale?: number; x?: number; z?: number; light?: boolean };

export function growPlant(history: History, { seed, group, scale = 1, x = 0, z = 0, light = false }: Options): Plant {
  const rand = random(seed);
  const days = readDays(history);
  const count = days.length;
  const nodes = skeleton(rand, light ? 120 : 620, light ? 0.17 : 0.082);
  const longest = nodes.reduce((max, n) => Math.max(max, n.path), 0);

  // Days sweep across the crown from left to right, so the tree reads like the chart under it.
  const order = nodes.map((n) => n.x + rand() * 0.55);
  const twigs = nodes.map((_, i) => i).filter((i) => nodes[i].tips <= (light ? 2 : 4) && nodes[i].y > 1.3).sort((a, b) => order[a] - order[b]);

  const leaves: number[] = [];
  const sprigs = new Float32Array(count * 3);
  const perDay = light ? 4 : Math.min(22, Math.max(6, Math.round(10500 / count)));
  const leafSize = light ? 0.125 : 0.056;
  const spread = light ? 0.24 : 0.17;

  const leaf = (p: number[], size: number, hang: number[], born: number, kind: number, day: number) => {
    // Face outwards from the crown, a little up and towards the viewer.
    const out = [p[0], (p[1] - 2.1) * 1.6, p[2]];
    const far = Math.hypot(...out) || 1;
    const nx = (rand() - 0.5) * 1.7 + (out[0] / far) * 0.7, ny = (rand() - 0.5) * 1.7 + (out[1] / far) * 0.7 + 0.4, nz = (rand() - 0.5) * 1.7 + (out[2] / far) * 0.7 + 0.45;
    // Leaves deep inside the crown get less light.
    const depth = Math.hypot(p[0] / 2.2, (p[1] - 2.2) / 0.95, p[2] / 1.35);
    const shade = Math.min(1.08, 0.32 + 0.72 * depth) * (0.78 + 0.22 * Math.min(1, Math.max(0, (p[1] - 1.3) / 1.6)));
    leaves.push(
      x + p[0] * scale, p[1] * scale, z + p[2] * scale, size * scale,
      x + hang[0] * scale, hang[1] * scale, z + hang[2] * scale, born,
      nx, ny, nz, kind,
      rand(), shade, group, day,
    );
  };

  // In the gold season five days at a time hang in one long chain, like an amaltas.
  const CHAIN = 5;
  let anchor = [0, 0, 0], length = 0;
  days.forEach((day, i) => {
    const node = nodes[twigs[Math.floor((i / count) * twigs.length)]];
    const born = (i / Math.max(1, count - 1)) * GROWN;
    node.born = Math.min(node.born, born);
    const c = [node.x + (rand() - 0.5) * 0.14, node.y + (rand() - 0.5) * 0.12, node.z + (rand() - 0.5) * 0.14];
    sprigs.set([x + c[0] * scale, c[1] * scale, z + c[2] * scale], i * 3);
    if (i % CHAIN === 0) { anchor = c; length = 0.4 + rand() * 0.65; }
    for (let j = 0; j < perDay; j++) {
      const a = rand() * Math.PI * 2, u = rand() * 2 - 1, r = Math.cbrt(rand()) * spread, flat = Math.sqrt(1 - u * u);
      const p = [c[0] + Math.cos(a) * flat * r, c[1] + u * r * 0.7, c[2] + Math.sin(a) * flat * r];
      const t = ((i % CHAIN) + j / perDay) / CHAIN;
      const girth = 0.11 * (1.15 - t);
      const hang = [anchor[0] + (rand() - 0.5) * girth, anchor[1] - 0.03 - t * length, anchor[2] + (rand() - 0.5) * girth];
      // Flowers are drawn larger than leaves, so the new highs stand out.
      leaf(p, leafSize * (0.72 + rand() * 0.56) * (day.kind === 1 ? 1.22 : 1), hang, born, day.kind, i);
    }
  });

  // Loose petals that drift down from the tree.
  if (!light) {
    for (let k = 0; k < 130; k++) {
      const i = Math.floor(rand() * count);
      const p = [(sprigs[i * 3] - x) / scale, sprigs[i * 3 + 1] / scale, (sprigs[i * 3 + 2] - z) / scale];
      leaf(p, 0.034, p, (i / Math.max(1, count - 1)) * GROWN, 6, i);
    }
  }

  for (let i = nodes.length - 1; i > 0; i--) nodes[nodes[i].parent].born = Math.min(nodes[nodes[i].parent].born, nodes[i].born);

  const branches: number[] = [];
  const radius = (n: Node) => (light ? 0.018 : 0.0079) * Math.max(1, n.tips) ** (1 / 2.05);
  const branch = (a: number[], r0: number, b: number[], r1: number, born: number, path: number, length: number) => {
    branches.push(x + a[0] * scale, a[1] * scale, z + a[2] * scale, r0 * scale, x + b[0] * scale, b[1] * scale, z + b[2] * scale, r1 * scale, born, path * scale, length * scale, group);
  };
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i], from = nodes[n.parent];
    const born = Number.isFinite(n.born) ? n.born : (n.path / longest) * GROWN;
    branch([from.x, from.y, from.z], Math.min(radius(from), radius(n) * 1.35), [n.x, n.y, n.z], radius(n), Math.max(0.004, born - 0.03), from.path, n.path - from.path);
  }
  // Roots flaring out where the trunk meets the ground.
  const trunk = radius(nodes[1]);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rand();
    branch([0, 0.2, 0], trunk * 0.7, [Math.cos(a) * (0.22 + rand() * 0.18), -0.005, Math.sin(a) * (0.14 + rand() * 0.12)], trunk * 0.12, 0.004, 0, 0.3);
  }

  return { branches: new Float32Array(branches), leaves: new Float32Array(leaves), sprigs, reach: longest * 0.62 * scale };
}

/** A small island with grass, and petals on the water, for a tree to stand on. Group 7 is always fully grown. */
export function ground(seed: number, x: number, z: number, scale: number, blades: number, petals = 0) {
  const rand = random(seed);
  const out = [x, 0.003, z, 1.25 * scale, x, 0.003, z, -1, 0, 1, 0, 5, rand(), 1, 7, -1];
  for (let i = 0; i < blades; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 1.12 * scale;
    const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r * 0.58;
    const tall = (0.05 + rand() * rand() * 0.16) * Math.min(1, scale + 0.2);
    out.push(bx, 0, bz, tall, bx, 0, bz, -1, 0, 0, 1, 4, rand(), 1, 7, -1);
  }
  for (let i = 0; i < petals; i++) {
    const a = rand() * Math.PI * 2, r = (0.4 + rand() * rand() * 3) * scale;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r * 0.6;
    out.push(px, 0.01, pz, 0.016 + rand() * 0.022, px, 0.01, pz, -1, 0, 1, 0, 7, rand(), 1, 7, -1);
  }
  return new Float32Array(out);
}
