/** A small WebGL2 renderer that draws any number of struck metal coins in one call. */

export type Coin = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; thick?: number; metal: readonly [number, number, number]; face: number };

/** The camera sees 10 units from top to bottom at depth 0. */
export const VIEW = 10;
const DISTANCE = 30;
const SEGMENTS = 96;

const VERT = `#version 300 es
in vec3 position; in vec3 normal; in float kind;
in vec4 m0; in vec4 m1; in vec4 m2; in vec4 m3; in vec4 tint;
uniform float aspect;
out vec3 vNormal; out vec3 vWorld; out vec2 vLocal; out vec3 vT; out vec3 vB; out float vKind; out vec4 vTint;
void main() {
  mat4 model = mat4(m0, m1, m2, m3);
  vec4 world = model * vec4(position, 1.0);
  mat3 turn = mat3(normalize(m0.xyz), normalize(m1.xyz), normalize(m2.xyz));
  vNormal = turn * normal; vT = turn[0]; vB = turn[1];
  vWorld = world.xyz; vLocal = position.xy; vKind = kind; vTint = tint;
  float depth = ${DISTANCE}.0 - world.z;
  float f = ${DISTANCE}.0 / ${VIEW / 2}.0;
  gl_Position = vec4(world.x * f / aspect, world.y * f, (depth - ${DISTANCE}.0) / 40.0 * depth, depth);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec2 vLocal; in vec3 vT; in vec3 vB; in float vKind; in vec4 vTint;
uniform sampler2D faces;
out vec4 color;

float box(vec3 d, vec3 at, float w) { return smoothstep(1.0 - w, 1.0 - w * 0.35, dot(d, normalize(at))); }

/* A photo studio made of maths: dark floor, bright ceiling, three soft lamps. */
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(0.10, 0.07, 0.05), vec3(0.75, 0.74, 0.72), smoothstep(-0.55, 0.75, d.y));
  c += vec3(1.5, 1.4, 1.25) * box(d, vec3(-0.7, 0.55, 0.6), 0.16);
  c += vec3(0.8, 0.85, 1.0) * box(d, vec3(0.9, 0.05, 0.35), 0.09);
  c += vec3(0.9) * box(d, vec3(0.15, 0.9, 0.15), 0.22);
  c += vec3(0.5, 0.48, 0.45) * box(d, vec3(-0.25, 0.2, 1.0), 0.14);
  return c;
}

void main() {
  vec3 n = normalize(vNormal);
  float cavity = 1.0;
  if (abs(vKind) > 0.5 && abs(vKind) < 1.5) {
    /* Struck design: the picture's brightness is its height. */
    vec2 uv = vec2(vLocal.x * sign(vKind), -vLocal.y) / 1.72 + 0.5;
    vec2 cell = vec2(mod(vTint.a, 2.0), floor(vTint.a / 2.0));
    vec2 at = (clamp(uv, 0.002, 0.998) + cell) * 0.5;
    float e = 1.6 / 1024.0;
    float h = texture(faces, at).r;
    float dx = texture(faces, at + vec2(e, 0.0)).r - texture(faces, at - vec2(e, 0.0)).r;
    float dy = texture(faces, at - vec2(0.0, e)).r - texture(faces, at + vec2(0.0, e)).r;
    n = normalize(n - 2.6 * (dx * sign(vKind) * normalize(vT) + dy * normalize(vB)));
    cavity = 1.05 + 0.55 * h;
  } else if (vKind > 1.5) {
    /* Grooves round the edge. */
    float a = atan(vLocal.y, vLocal.x);
    vec3 around = normalize(-sin(a) * vT + cos(a) * vB);
    n = normalize(n + around * 0.7 * sin(a * 150.0));
  }
  vec3 view = normalize(vec3(0.0, 0.0, ${DISTANCE}.0) - vWorld);
  float edge = pow(1.0 - max(dot(n, view), 0.0), 4.0);
  vec3 c = studio(reflect(-view, n)) * mix(vTint.rgb, vec3(1.0), edge * 0.6) * cavity;
  c += vTint.rgb * 0.12 * max(dot(n, normalize(vec3(-0.4, 0.7, 0.6))), 0.0);
  c = c / (1.0 + c * 0.22);
  color = vec4(pow(c, vec3(0.92)), 1.0);
}`;

/** Coin cross-section from the centre of the front to the centre of the back: radius, depth, normal, kind. */
const PROFILE: [number, number, number, number, number][][] = [
  [[0, 0.07, 0, 1, 1], [0.86, 0.07, 0, 1, 1]],
  [[0.86, 0.07, -0.8, 0.6, 0], [0.89, 0.11, -0.2, 1, 0]],
  [[0.89, 0.11, 0, 1, 0], [0.96, 0.11, 0, 1, 0]],
  [[0.96, 0.11, 0.2, 1, 0], [1, 0.075, 1, 0.3, 0]],
  [[1, 0.075, 1, 0, 2], [1, -0.075, 1, 0, 2]],
  [[1, -0.075, 1, -0.3, 0], [0.96, -0.11, 0.2, -1, 0]],
  [[0.96, -0.11, 0, -1, 0], [0.89, -0.11, 0, -1, 0]],
  [[0.89, -0.11, -0.2, -1, 0], [0.86, -0.07, -0.8, -0.6, 0]],
  [[0.86, -0.07, 0, -1, -1], [0, -0.07, 0, -1, -1]],
];

function mesh() {
  const out: number[] = [];
  const vertex = ([r, z, nr, nz, kind]: number[], a: number) => {
    const c = Math.cos(a), s = Math.sin(a), len = Math.hypot(nr, nz);
    out.push(r * c, r * s, z, (nr / len) * c, (nr / len) * s, nz / len, kind);
  };
  for (const [p, q] of PROFILE) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2, b = ((i + 1) / SEGMENTS) * Math.PI * 2;
      vertex(p, a); vertex(q, a); vertex(q, b);
      vertex(p, a); vertex(q, b); vertex(p, b);
    }
  }
  return new Float32Array(out);
}

/** The four coin designs, drawn white-on-grey into one 2×2 picture. */
function designs() {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 1024;
  const g = sheet.getContext("2d")!;
  g.fillStyle = "#555";
  g.fillRect(0, 0, 1024, 1024);
  const legends = ["TWENTY FOUR CARAT · PURE GOLD · ", "MUTUAL FUND PRICES · EVERY DAY · ", "OPEN · CLOSE · ALLOTMENT · LISTING · ", "ABOVE · BELOW · DROP · DIGEST · "];
  legends.forEach((legend, i) => {
    g.save();
    g.translate((i % 2) * 512 + 256, Math.floor(i / 2) * 512 + 256);
    g.filter = "blur(1.5px)";
    g.strokeStyle = g.fillStyle = "#fff";
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 7;
    g.beginPath(); g.arc(0, 0, 178, 0, Math.PI * 2); g.stroke();
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      g.beginPath(); g.arc(Math.cos(a) * 244, Math.sin(a) * 244, 4, 0, Math.PI * 2); g.fill();
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "800 28px system-ui, sans-serif";
    const widths = [...legend].map((c) => g.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let angle = -Math.PI / 2;
    [...legend].forEach((c, k) => {
      const span = (widths[k] / total) * Math.PI * 2;
      g.save(); g.rotate(angle + span / 2 + Math.PI / 2); g.fillText(c, 0, -212); g.restore();
      angle += span;
    });
    g.lineWidth = 26;
    if (i === 0) {
      g.font = "900 230px system-ui, sans-serif";
      g.fillText("₹", 0, 8);
    } else if (i === 1) {
      for (const [k, h] of [55, 90, 75, 135].entries()) g.fillRect(-105 + k * 58, 95 - h, 36, h);
      g.beginPath(); g.moveTo(-105, -5); g.lineTo(-40, -60); g.lineTo(10, -32); g.lineTo(95, -108); g.stroke();
      g.beginPath(); g.moveTo(45, -112); g.lineTo(98, -112); g.lineTo(98, -60); g.stroke();
    } else if (i === 2) {
      g.font = "900 150px system-ui, sans-serif";
      g.fillText("IPO", 0, 10);
    } else {
      g.beginPath();
      g.moveTo(-100, 55); g.quadraticCurveTo(-70, 30, -68, -20); g.bezierCurveTo(-66, -125, 66, -125, 68, -20);
      g.quadraticCurveTo(70, 30, 100, 55); g.closePath(); g.fill();
      g.beginPath(); g.arc(0, 82, 28, 0, Math.PI); g.fill();
      g.beginPath(); g.arc(0, -108, 15, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  });
  return sheet;
}

export function createCoins(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(shader)); return null; }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(program)); return null; }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const points = mesh();
  const shape = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, shape);
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  const attribute = (name: string, size: number, stride: number, offset: number, each = 0) => {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(at, each);
  };
  attribute("position", 3, 7, 0);
  attribute("normal", 3, 7, 3);
  attribute("kind", 1, 7, 6);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  ["m0", "m1", "m2", "m3", "tint"].forEach((name, i) => attribute(name, 4, 20, i * 4, 1));

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, designs());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

  const aspect = gl.getUniformLocation(program, "aspect");
  let data = new Float32Array(20 * 64);

  return {
    draw(coins: Coin[]) {
      const ratio = Math.min(window.devicePixelRatio, 2);
      const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!coins.length) return;
      if (data.length < coins.length * 20) data = new Float32Array(coins.length * 40);
      coins.forEach((c, i) => {
        const cx = Math.cos(c.rx), sx = Math.sin(c.rx), cy = Math.cos(c.ry), sy = Math.sin(c.ry), cz = Math.cos(c.rz), sz = Math.sin(c.rz);
        const s = c.s, t = c.s * (c.thick ?? 1);
        // Turn on y (spin), then x (tip), then z (roll).
        data.set([
          (cz * cy - sz * sx * sy) * s, (sz * cy + cz * sx * sy) * s, -cx * sy * s, 0,
          -sz * cx * s, cz * cx * s, sx * s, 0,
          (cz * sy + sz * sx * cy) * t, (sz * sy - cz * sx * cy) * t, cx * cy * t, 0,
          c.x, c.y, c.z, 1,
          c.metal[0], c.metal[1], c.metal[2], c.face,
        ], i * 20);
      });
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1f(aspect, w / h);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, coins.length * 20), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, points.length / 7, coins.length);
    },
    destroy() {
      gl.deleteProgram(program);
      gl.deleteBuffer(shape);
      gl.deleteBuffer(instances);
      gl.deleteTexture(texture);
      gl.deleteVertexArray(vao);
    },
  };
}
