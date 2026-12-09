const DURATION = 2400;
const HAZE = 0.06;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth random noise, roughly between -1 and 1. A new pattern every time. */
function noiseMaker() {
  const table = Float32Array.from({ length: 65536 }, () => Math.random() * 2 - 1);
  const at = (x: number, y: number) => table[((y & 255) << 8) | (x & 255)];
  const one = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * u;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * u;
    return top + (bottom - top) * v;
  };
  // Several sizes of detail added together, each turned a little so no grid shows.
  return (x: number, y: number, layers: number) => {
    let sum = 0, strength = 0.66;
    for (let i = 0; i < layers; i++) {
      sum += one(x, y) * strength;
      const nx = 1.62 * x - 1.18 * y + 19.7;
      y = 1.18 * x + 1.62 * y + 7.3;
      x = nx;
      strength *= 0.52;
    }
    return sum;
  };
}

/** For every point on a grid over the screen, how far into the spread the ink reaches it. */
function inkField(width: number, height: number, ox: number, oy: number) {
  const noise = noiseMaker();
  const cell = Math.max(2.8, Math.sqrt((width * height) / 90000));
  const cols = Math.ceil(width / cell) + 5, rows = Math.ceil(height / cell) + 5;
  const size = Math.hypot(width, height);
  const reach = new Float32Array(cols * rows), drift = new Float32Array(cols * rows * 2), haze = new Float32Array(cols * rows);
  let most = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const n = j * cols + i;
      const x = ((i - 2) * cell) / size, y = ((j - 2) * cell) / size;
      const away = Math.hypot(x - ox / size, y - oy / size);
      // Calm near the button, wilder as it spreads.
      const wild = smooth(0.005, 0.2, away);
      // Bending the space twice, broadly and then finely, gives the curls of ink in water.
      const bx = x + wild * 0.12 * noise(x * 4.2, y * 4.2, 4);
      const by = y + wild * 0.12 * noise(x * 4.2 + 31, y * 4.2 + 17, 4);
      const qx = bx + wild * 0.045 * noise(bx * 13 + 3, by * 13 + 67, 3);
      const qy = by + wild * 0.045 * noise(bx * 13 + 47, by * 13 + 29, 3);
      const ridge = (px: number, py: number) => 1 - Math.min(1, Math.abs(noise(px, py, 3)) * 1.7);
      const t = Math.hypot(qx - ox / size, qy - oy / size)
        + wild * (0.07 * noise(qx * 17, qy * 17, 5) - 0.11 * ridge(qx * 7.5 + 5, qy * 7.5 + 41) ** 8 - 0.055 * ridge(qx * 19 + 83, qy * 19 + 11) ** 9)
        + 0.007 * noise(x * 90, y * 90, 2);
      reach[n] = t;
      if (t > most) most = t;
      const phase = noise(x * 11 + 71, y * 11 + 3, 2) * 7;
      drift[n * 2] = Math.cos(phase) * wild * 0.012;
      drift[n * 2 + 1] = Math.sin(phase) * wild * 0.012;
      // Thin see-through streaks that run ahead of the solid ink.
      haze[n] = wild * (0.005 + HAZE * ridge(qx * 24 + 9, qy * 24 + 55) ** 4);
    }
  }
  return { cell, cols, rows, reach, drift, haze, most };
}

/** Traces the outline of every point whose value is below `level`, as an SVG path. */
function tracer(cols: number, rows: number, cell: number) {
  const next = new Int32Array(cols * rows * 2);
  return (value: Float32Array, level: number) => {
    next.fill(-1);
    const used: number[] = [];
    const corner = [0, 0, 0, 0], edge = [0, 0, 0, 0], inside = [false, false, false, false];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const n = j * cols + i;
        corner[0] = value[n];
        corner[1] = value[n + 1];
        corner[2] = value[n + cols + 1];
        corner[3] = value[n + cols];
        let count = 0;
        for (let k = 0; k < 4; k++) if ((inside[k] = corner[k] < level)) count++;
        if (count === 0 || count === 4) continue;
        edge[0] = n * 2;
        edge[1] = (n + 1) * 2 + 1;
        edge[2] = (n + cols) * 2;
        edge[3] = n * 2 + 1;
        for (let k = 0; k < 4; k++) {
          if (!inside[k] || inside[(k + 1) % 4]) continue;
          let m = (k + 1) % 4;
          while (inside[m] || !inside[(m + 1) % 4]) m = (m + 1) % 4;
          next[edge[k]] = edge[m];
          used.push(edge[k]);
        }
      }
    }
    const point = (id: number) => {
      const n = id >> 1, down = id & 1;
      const a = value[n], b = value[n + (down ? cols : 1)];
      const t = (level - a) / (b - a);
      const x = ((n % cols) - 2 + (down ? 0 : t)) * cell;
      const y = (Math.floor(n / cols) - 2 + (down ? t : 0)) * cell;
      return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
    };
    let path = "";
    for (const start of used) {
      if (next[start] < 0) continue;
      path += "M";
      let id = start;
      while (next[id] >= 0) {
        path += `${point(id)} `;
        const following = next[id];
        next[id] = -1;
        id = following;
      }
      path += "Z";
    }
    return path || "M0 0Z";
  };
}

/** Runs `apply` and uncovers the result with ink spreading out from the point (x, y). */
export async function inkSpread(x: number, y: number, apply: () => void) {
  if (!document.startViewTransition) return apply();

  const width = window.innerWidth, height = window.innerHeight;
  const field = inkField(width, height, x, y);
  const { cols, rows, reach, drift, haze, most } = field;
  // The grid's border is never inked, so every outline closes on itself.
  const border = (n: number) => n % cols === 0 || n % cols === cols - 1 || n < cols || n >= cols * (rows - 1);
  const trace = tracer(cols, rows, field.cell);
  const solid = new Float32Array(cols * rows), soft = new Float32Array(cols * rows);

  const root = document.documentElement;
  const sheet = document.createElement("style");
  const fringe = document.createElement("canvas");
  fringe.className = "ink-fringe";
  fringe.setAttribute("aria-hidden", "true");
  const ratio = Math.min(1.5, window.devicePixelRatio || 1);
  fringe.width = width * ratio;
  fringe.height = height * ratio;
  const pen = fringe.getContext("2d")!;

  try {
    root.classList.add("ink-turn");
    document.head.appendChild(sheet);
    sheet.sheet!.insertRule('.ink-turn::view-transition-new(root) { clip-path: path("M0 0Z"); }');
    const clip = (sheet.sheet!.cssRules[0] as CSSStyleRule).style;

    const transition = document.startViewTransition(() => {
      apply();
      document.body.appendChild(fringe);
    });
    await transition.ready;
    const colour = `rgb(${getComputedStyle(root).getPropertyValue("--canvas").trim().split(" ").join(",")})`;
    // An invisible animation holds the transition open for as long as the ink is moving.
    const clock = root.animate({ opacity: [1, 1] }, { duration: DURATION, fill: "both", pseudoElement: "::view-transition-group(root)" });

    await new Promise<void>((done) => {
      const frame = () => {
        const u = clock.playState === "finished" ? 1 : Math.min(1, Number(clock.currentTime ?? 0) / DURATION);
        // A drop on the button that bursts outwards, then slows into the far corner.
        const level = u ** 0.6 * smooth(-0.03, 0.12, u) * (most + 0.03);
        const time = u * 5, c = Math.cos(time), s = Math.sin(time);
        for (let n = 0; n < solid.length; n++) {
          const edge = border(n);
          solid[n] = edge ? 99 : reach[n] + drift[n * 2] * s + drift[n * 2 + 1] * c;
          soft[n] = edge ? 99 : solid[n] - haze[n];
        }
        const shape = trace(solid, level);
        clip.clipPath = `path("${shape}")`;

        pen.setTransform(ratio, 0, 0, ratio, 0, 0);
        pen.clearRect(0, 0, width, height);
        if (u < 1) {
          pen.fillStyle = colour;
          pen.globalAlpha = 0.52 * (1 - smooth(0.85, 1, u));
          pen.fill(new Path2D(trace(soft, level)));
          pen.globalAlpha = 1;
          pen.globalCompositeOperation = "destination-out";
          pen.fill(new Path2D(shape));
          pen.globalCompositeOperation = "source-over";
          requestAnimationFrame(frame);
        } else done();
      };
      frame();
    });
    clock.finish();
    await transition.finished;
  } catch {
    // The browser skipped the effect, for example because the tab was hidden. The theme still changes.
    if (!fringe.isConnected) apply();
  } finally {
    fringe.remove();
    sheet.remove();
    root.classList.remove("ink-turn");
  }
}
