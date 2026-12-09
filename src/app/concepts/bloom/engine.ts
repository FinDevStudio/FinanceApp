/** Draws the dusk sky, the pond and the data trees with plain WebGL2. */

export type Vec3 = [number, number, number];
export type Camera = { eye: Vec3; target: Vec3; fov: number; shiftX: number; shiftY: number };
export type Frame = {
  time: number;
  camera: Camera;
  /** Growth clock for each of the eight groups. */
  grow: Float32Array;
  reach: number;
  shed: number;
  gold: number;
  storm: number;
  /** Day kind to light up, or -1. */
  focus: number;
  /** Day of the main tree under the pointer, or -1. */
  hover: number;
  wind: number;
  sets: string[];
  bird: Float32Array | null;
  /** Glowing points behind the bird: x, y, z and strength for each. */
  sparks: Float32Array | null;
};

const COMMON = `
const vec3 SUN = vec3(0.0744, 0.0992, -0.9923);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.13) * 0.3 + noise(p * 4.31) * 0.15; }
`;

/* Leaves and branches bend with the same maths, so they stay joined. */
const SWAY = `
uniform float uTime, uWind;
vec3 sway(vec3 p) {
  float lift = clamp(p.y * 0.4, 0.0, 1.3) * (0.75 + uWind * 1.7);
  p.x += (sin(uTime * 1.1 + p.y * 1.7 + p.x * 0.9) * 0.022 + sin(uTime * 2.7 + p.z * 3.1 + p.x * 2.3) * 0.006) * lift;
  p.z += cos(uTime * 0.9 + p.x * 1.3 + p.y) * 0.014 * lift;
  return p;
}
`;

const SCREEN_VERT = `#version 300 es
out vec2 vNdc;
void main() {
  vNdc = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.0, 1.0);
}`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uEye, uForward, uRight, uUp;
uniform vec2 uShift, uRes;
uniform float uTime, uGold, uStorm, uMirrorPass;
uniform sampler2D uReflection;
out vec4 color;
${COMMON}
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(vec3(1.0, 0.67, 0.46), vec3(0.86, 0.35, 0.54), smoothstep(0.0, 0.07, h));
  c = mix(c, vec3(0.31, 0.15, 0.48), smoothstep(0.045, 0.19, h));
  c = mix(c, vec3(0.065, 0.042, 0.19), smoothstep(0.14, 0.46, h));
  vec3 g = mix(vec3(1.0, 0.80, 0.40), vec3(0.74, 0.37, 0.08), smoothstep(0.0, 0.09, h));
  g = mix(g, vec3(0.27, 0.10, 0.07), smoothstep(0.06, 0.23, h));
  g = mix(g, vec3(0.075, 0.032, 0.075), smoothstep(0.18, 0.5, h));
  c = mix(c, g, uGold);

  float sun = max(dot(d, SUN), 0.0);
  float clear = 1.0 - uStorm;
  c += vec3(1.0, 0.68, 0.40) * (pow(sun, 40.0) * 0.30 + pow(sun, 7.0) * 0.10) * clear;
  c = mix(c, vec3(1.0, 0.91, 0.72), smoothstep(0.99880, 0.99903, sun) * clear * (1.0 - uMirrorPass));

  float a = atan(d.x, -d.z);
  vec2 q = vec2(a * 4.0 + uTime * 0.014, h * 52.0);
  float cloud = smoothstep(0.52, 0.86, fbm(q)) * smoothstep(0.015, 0.06, h) * (1.0 - smoothstep(0.11, 0.24, h));
  c = mix(c, mix(vec3(0.52, 0.2, 0.46), vec3(1.0, 0.62, 0.52), pow(sun, 10.0)), cloud * (0.6 - uGold * 0.3));

  vec2 sp = vec2(a, d.y) * 150.0;
  float seed = hash(floor(sp));
  float star = step(0.983, seed) * smoothstep(0.32, 0.0, length(fract(sp) - 0.5));
  c += star * smoothstep(0.11, 0.3, h) * (0.55 + 0.45 * sin(uTime * 1.7 + seed * 400.0)) * clear;

  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.46, 0.53, 0.78), uStorm);
  c += vec3(0.5, 0.55, 0.8) * smoothstep(0.35, 0.8, fbm(vec2(a * 5.0 + uTime * 0.05, h * 14.0))) * uStorm * 0.09;

  vec3 haze = mix(mix(vec3(0.43, 0.19, 0.45), vec3(0.46, 0.24, 0.08), uGold), vec3(0.17, 0.2, 0.33), uStorm);
  float farHill = 0.012 + fbm(vec2(a * 4.0 + 3.0, 0.0)) * 0.05;
  float nearHill = -0.004 + fbm(vec2(a * 7.0 + 11.0, 2.0)) * 0.034;
  if (d.y < farHill) c = mix(c, haze, 0.72);
  if (d.y < nearHill) c = haze * 0.5;
  return c;
}
void main() {
  vec3 d = normalize(uForward + uRight * (vNdc.x - uShift.x) + uUp * (vNdc.y - uShift.y));
  if (uMirrorPass > 0.5) { color = vec4(sky(vec3(d.x, abs(d.y), d.z)), 1.0); return; }
  if (d.y >= 0.0) { color = vec4(sky(d), 1.0); return; }
  float t = -uEye.y / d.y;
  vec3 p = uEye + d * t;
  float w1 = noise(p.xz * vec2(1.7, 4.6) + vec2(uTime * 0.18, uTime * 0.55));
  float w2 = noise(p.xz * vec2(5.0, 15.0) - vec2(uTime * 0.35, uTime * 0.85));
  float fade = 1.0 / (1.0 + t * 0.05);
  vec2 uv = gl_FragCoord.xy / uRes + vec2((w1 - 0.5) * 0.008, (w2 - 0.5) * 0.022 + (w1 - 0.5) * 0.016) * (fade + uStorm * 0.5);
  vec3 mirrored = texture(uReflection, uv).rgb;
  float fresnel = pow(1.0 - clamp(-d.y * 2.4, 0.0, 1.0), 2.0);
  vec3 deep = mix(vec3(0.045, 0.032, 0.13), vec3(0.11, 0.05, 0.03), uGold);
  vec3 c = mix(deep, mirrored, 0.42 + 0.5 * fresnel);
  float offPath = p.x - uEye.x - (p.z - uEye.z) * (SUN.x / SUN.z);
  c += vec3(1.0, 0.74, 0.46) * smoothstep(0.74, 0.95, w2) * w1 * exp(-offPath * offPath * 0.7) * 0.7 * (1.0 - uStorm);
  color = vec4(c, 1.0);
}`;

const LEAF_VERT = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 aPlace;
layout(location = 2) in vec4 aHang;
layout(location = 3) in vec4 aFacing;
layout(location = 4) in vec4 aMore;
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform float uGold, uShed, uHover, uMirror;
uniform float uGrow[8];
out vec2 vUv; out vec3 vNormal; out vec3 vWorld;
out float vKind, vSeed, vShade, vHover, vGold;
${SWAY}
void main() {
  int group = int(aMore.z + 0.5);
  float kind = aFacing.w;
  float seed = aMore.x;
  float pop = clamp((uGrow[group] - aHang.w) * 60.0, 0.0, 1.0);
  if (pop <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float back = pop - 1.0;
  float size = aPlace.w * (1.0 + 2.7 * back * back * back + 1.7 * back * back);
  float gold = (group == 0 && kind < 3.5) ? smoothstep(0.0, 1.0, clamp(uGold * 1.7 - seed * 0.7, 0.0, 1.0)) : 0.0;
  vec3 center = mix(aPlace.xyz, aHang.xyz, gold);
  size *= 1.0 - 0.3 * gold;
  vHover = (group == 0 && kind < 3.5 && abs(aMore.w - uHover) < 0.5) ? 1.0 : 0.0;
  size *= 1.0 + vHover * 0.9;
  vec3 world;
  vec3 n = normalize(aFacing.xyz);
  if (kind > 4.5 && kind < 5.5) {
    world = center + vec3(corner.x * size, 0.0, corner.y * size * 0.6);
    n = vec3(0.0, 1.0, 0.0);
  } else if (kind > 3.5 && kind < 4.5) {
    float up = corner.y * 0.5 + 0.5;
    float lean = (seed - 0.5) * 0.8 + sin(uTime * 1.8 + center.x * 3.0 + seed * 9.0) * (0.12 + uWind * 0.3);
    world = center + vec3(corner.x * size * 0.13 + lean * up * up * size, up * size, 0.0);
    n = vec3(0.0, 0.3, 1.0);
  } else {
    float flutter = sin(uTime * (1.6 + seed * 2.4) + seed * 70.0) * (0.14 + uWind * 0.5);
    float shed = 0.0;
    if (kind > 5.5 && kind < 6.5) {
      float fall = fract(uTime * (0.045 + seed * 0.05) + seed * 7.0);
      center += vec3(sin(fall * 13.0 + seed * 9.0) * 0.22 + fall * 0.7, -fall * center.y, cos(fall * 9.0 + seed * 4.0) * 0.25);
      flutter = fall * 22.0 + seed * 6.0;
    } else if (group == 0 && uShed > 0.0) {
      shed = clamp(uShed * 1.8 - seed * 0.8, 0.0, 1.0);
      center.y = max(center.y - shed * shed * (center.y + 0.4), 0.01);
      center.x += sin(shed * 7.0 + seed * 20.0) * 0.35 * shed + shed * 0.3;
      flutter += shed * 11.0;
    }
    if (kind < 5.5 && shed < 0.05) center = sway(center);
    vec3 tangent = normalize(cross(n, vec3(sin(seed * 43.0), cos(seed * 17.0), 0.35)));
    vec3 side = cross(n, tangent);
    if (dot(n, uEye - center) < 0.0) n = -n;
    vec3 turned = side * cos(flutter) + n * sin(flutter);
    n = n * cos(flutter) - side * sin(flutter);
    world = center + tangent * corner.x * size + turned * corner.y * size;
  }
  vUv = corner; vNormal = n; vWorld = world; vKind = kind; vSeed = seed; vShade = aMore.y; vGold = gold;
  world.y *= uMirror;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;

const LEAF_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vNormal; in vec3 vWorld;
in float vKind, vSeed, vShade, vHover, vGold;
uniform vec3 uEye;
uniform float uStorm, uFocus, uMirror, uGold;
out vec4 color;
${COMMON}
void main() {
  vec2 uv = vUv;
  float kind = floor(vKind + 0.5);
  float inside;
  vec3 base;
  float glow = 0.0;
  if (kind == 1.0 || kind == 6.0 || kind == 7.0) {
    float r = length(uv), angle = atan(uv.y, uv.x) + vSeed * 6.0;
    inside = (0.6 + 0.36 * abs(cos(angle * 2.5))) - r;
    base = mix(vec3(0.98, 0.10, 0.34), vec3(1.0, 0.36, 0.52), vSeed);
    if (vSeed > 0.78) base = vec3(1.0, 0.64, 0.76);
    base = mix(vec3(1.0, 0.85, 0.42), base, smoothstep(0.08, 0.34, r));
    if (kind > 5.5) base = mix(base, vec3(1.0, 0.72, 0.1), uGold) * (kind > 6.5 ? 0.82 : 1.0);
    glow = 0.3;
  } else if (kind == 4.0) {
    float up = uv.y * 0.5 + 0.5;
    inside = (1.0 - up) - abs(uv.x);
    base = mix(vec3(0.04, 0.14, 0.12), vec3(0.36, 0.55, 0.26), up);
  } else if (kind == 5.0) {
    if (uMirror < 0.0) discard;
    inside = 1.0 - length(uv) - (noise(uv * 7.0 + vSeed * 9.0) - 0.5) * 0.35;
    base = mix(vec3(0.045, 0.085, 0.095), vec3(0.13, 0.23, 0.14), fbm(uv * 14.0));
  } else {
    float width = 0.66 * (1.0 - uv.y * uv.y) * (1.0 - 0.28 * uv.y);
    inside = width - abs(uv.x);
    if (kind == 0.0) base = mix(vec3(0.05, 0.37, 0.31), vec3(0.50, 0.80, 0.30), vSeed * vSeed);
    else if (kind == 2.0) base = mix(vec3(0.84, 0.50, 0.04), vec3(0.97, 0.74, 0.18), vSeed);
    else base = mix(vec3(0.36, 0.16, 0.11), vec3(0.62, 0.30, 0.11), vSeed);
    base *= 1.0 - 0.24 * smoothstep(0.1, 0.0, abs(uv.x));
  }
  if (vGold > 0.0) {
    inside = mix(inside, 0.78 - length(uv), vGold);
    base = mix(base, mix(vec3(0.84, 0.46, 0.0), vec3(0.98, 0.80, 0.18), vSeed), vGold);
    glow = mix(glow, step(0.94, vSeed) * 0.45, vGold);
  }
  float soft = fwidth(inside) + 0.001;
  float alpha = smoothstep(-soft, soft, inside);
  if (alpha < (uMirror < 0.0 ? 0.5 : 0.03)) discard;

  vec3 n = normalize(vNormal);
  vec3 view = normalize(uEye - vWorld);
  float key = max(dot(n, normalize(vec3(-0.55, 0.72, 0.5))), 0.0);
  float through = pow(max(dot(-view, SUN), 0.0), 18.0);
  vec3 c = base * (0.36 + 0.68 * key + glow) * mix(1.0, vShade, 0.9);
  c += base * vec3(1.25, 0.72, 0.46) * through * (1.15 - vShade * 0.35) * (1.0 - uStorm) * 0.5;
  c += vec3(0.30, 0.12, 0.34) * (1.0 - key) * 0.16 * (1.0 - uGold);
  c = mix(c, c * vec3(0.52, 0.64, 0.92), uStorm * 0.8);
  if (uFocus >= 0.0 && kind < 3.5) {
    c = abs(kind - uFocus) < 0.5 ? c * 1.3 + base * 0.25 : vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(0.55, 0.46, 0.78) * 0.45;
  }
  c += vHover * vec3(0.75, 0.6, 0.4);
  color = vec4(c, alpha);
}`;

const BARK_VERT = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 aFrom;
layout(location = 2) in vec4 aTo;
layout(location = 3) in vec4 aInfo;
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform float uReach, uMirror;
uniform float uGrow[8];
out float vAcross, vAlong, vLength, vR0, vR1;
out vec3 vSide, vView, vWorld;
${SWAY}
void main() {
  int group = int(aInfo.w + 0.5);
  float byTime = clamp((uGrow[group] - aInfo.x) * 36.0, 0.0, 1.0);
  float bySprout = group == 0 ? clamp((uReach - aInfo.y) / max(aInfo.z, 0.0001), 0.0, 1.0) : 0.0;
  float g = max(byTime, bySprout);
  if (g <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec3 a = sway(aFrom.xyz);
  vec3 b = mix(a, sway(aTo.xyz), g);
  float age = group == 0 ? 0.62 + 0.38 * clamp(uGrow[0], 0.0, 1.0) : 1.0;
  float r0 = aFrom.w * age, r1 = mix(aFrom.w, aTo.w, g) * age;
  vec3 axis = b - a;
  float len = length(axis);
  axis /= max(len, 0.00001);
  vec3 view = normalize(uEye - (a + b) * 0.5);
  vec3 side = normalize(cross(axis, view));
  float wide = max(r0, r1);
  float along = mix(-r0, len + r1, corner.y);
  vec3 world = a + axis * along + side * corner.x * wide;
  vAcross = corner.x * wide; vAlong = along; vLength = len; vR0 = r0; vR1 = r1;
  vSide = side; vView = view; vWorld = world;
  world.y *= uMirror;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;

const BARK_FRAG = `#version 300 es
precision highp float;
in float vAcross, vAlong, vLength, vR0, vR1;
in vec3 vSide, vView, vWorld;
uniform float uStorm, uGold, uMirror;
out vec4 color;
${COMMON}
void main() {
  float r = mix(vR0, vR1, clamp(vAlong / max(vLength, 0.00001), 0.0, 1.0));
  float past = vAlong - clamp(vAlong, 0.0, vLength);
  float inside = r - length(vec2(vAcross, past));
  float soft = fwidth(inside) + 0.00001;
  float alpha = smoothstep(-soft, soft, inside);
  if (alpha < (uMirror < 0.0 ? 0.5 : 0.03)) discard;
  float u = clamp(vAcross / r, -1.0, 1.0);
  vec3 n = normalize(vSide * u + vView * sqrt(1.0 - u * u));
  float key = max(dot(n, normalize(vec3(-0.55, 0.72, 0.5))), 0.0);
  vec3 bark = vec3(0.20, 0.105, 0.115) * (0.5 + 1.0 * key);
  bark *= 0.78 + 0.45 * noise(vec2(vAcross * 190.0, vWorld.y * 26.0 + vWorld.x * 11.0));
  bark += mix(vec3(1.0, 0.48, 0.36), vec3(1.0, 0.72, 0.2), uGold) * pow(abs(u), 3.5) * 0.5 * (1.0 - uStorm);
  color = vec4(bark, alpha);
}`;

const FLY_VERT = `#version 300 es
layout(location = 0) in vec4 seed;
uniform mat4 uViewProj;
uniform float uTime, uPixel, uCentre;
out float vPulse;
void main() {
  vec3 p = vec3(uCentre + (seed.x - 0.5) * 8.0 + sin(uTime * 0.31 + seed.w * 19.0) * 0.5, 0.08 + seed.y * seed.y * 1.9 + sin(uTime * 0.67 + seed.w * 31.0) * 0.14, (seed.z - 0.35) * 4.5);
  gl_Position = uViewProj * vec4(p, 1.0);
  gl_PointSize = (14.0 + 34.0 * seed.w) * uPixel / max(gl_Position.w, 0.5);
  vPulse = pow(0.5 + 0.5 * sin(uTime * (0.9 + seed.w) + seed.x * 50.0), 3.0);
}`;

const FLY_FRAG = `#version 300 es
precision highp float;
in float vPulse;
uniform float uStorm;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float light = exp(-d * d * 9.0) * 1.3 + exp(-d * d * 2.5) * 0.22;
  color = vec4(vec3(1.0, 0.83, 0.45) * light * vPulse * (1.0 - uStorm) * smoothstep(1.0, 0.7, d), 1.0);
}`;

const BIRD_VERT = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
uniform mat4 uViewProj;
out vec3 vNormal;
void main() { vNormal = normal; gl_Position = uViewProj * vec4(position, 1.0); }`;

const BIRD_FRAG = `#version 300 es
precision highp float;
in vec3 vNormal;
out vec4 color;
void main() {
  float key = clamp(dot(normalize(vNormal), normalize(vec3(-0.4, 0.8, 0.45))), 0.0, 1.0);
  color = vec4(mix(vec3(0.74, 0.6, 0.82), vec3(1.06, 1.02, 0.95), key), 1.0);
}`;

const SPARK_VERT = `#version 300 es
layout(location = 0) in vec4 spark;
uniform mat4 uViewProj;
uniform float uPixel;
out float vLight;
void main() {
  gl_Position = uViewProj * vec4(spark.xyz, 1.0);
  gl_PointSize = (90.0 + 240.0 * min(spark.w, 2.0)) * step(0.01, spark.w) * uPixel / max(gl_Position.w, 0.5);
  vLight = spark.w;
}`;

const SPARK_FRAG = `#version 300 es
precision highp float;
in float vLight;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float light = (exp(-d * d * 12.0) + exp(-d * d * 3.0) * 0.25) * smoothstep(1.0, 0.7, d);
  color = vec4(vec3(1.0, 0.86, 0.55) * light * vLight * 1.6, 1.0);
}`;

const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uTex;
uniform vec2 uStep;
out vec4 color;
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = (texture(uTex, uv + uStep * vec2(-1.0, -1.0)).rgb + texture(uTex, uv + uStep * vec2(1.0, -1.0)).rgb
    + texture(uTex, uv + uStep * vec2(-1.0, 1.0)).rgb + texture(uTex, uv + uStep * vec2(1.0, 1.0)).rgb) * 0.25;
  float bright = max(max(c.r, c.g), c.b);
  color = vec4(c * smoothstep(0.8, 1.08, bright), 1.0);
}`;

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uTex;
uniform vec2 uStep;
out vec4 color;
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uTex, uv).rgb * 0.227
    + (texture(uTex, uv + uStep * 1.385).rgb + texture(uTex, uv - uStep * 1.385).rgb) * 0.316
    + (texture(uTex, uv + uStep * 3.231).rgb + texture(uTex, uv - uStep * 3.231).rgb) * 0.0703;
  color = vec4(c, 1.0);
}`;

const FINAL_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uScene, uGlow, uHaze;
uniform vec2 uRes;
uniform float uTime, uStorm;
out vec4 color;
${COMMON}
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uScene, uv).rgb;
  c += texture(uGlow, uv).rgb * 0.3 + texture(uHaze, uv).rgb * 0.34;
  if (uStorm > 0.01) {
    float aspect = uRes.x / uRes.y;
    for (int i = 0; i < 2; i++) {
      float f = float(i);
      vec2 p = vec2(uv.x * aspect + uv.y * 0.13, uv.y) * vec2(95.0 + f * 70.0, 6.0 + f * 5.0);
      float column = floor(p.x);
      float y = p.y + uTime * (8.0 + f * 6.0) + hash(vec2(column, f + 3.0)) * 40.0;
      float drop = step(0.8, hash(vec2(column, floor(y)))) * smoothstep(0.5, 0.05, abs(fract(p.x) - 0.5)) * smoothstep(0.0, 0.35, fract(y)) * smoothstep(1.0, 0.55, fract(y));
      c += vec3(0.65, 0.75, 1.0) * drop * (0.26 - f * 0.1) * uStorm;
    }
  }
  c = mix(c, vec3(1.0), smoothstep(1.0, 1.9, max(max(c.r, c.g), c.b)) * 0.35);
  vec2 off = uv - 0.5;
  c *= 1.0 - dot(off, off) * 0.42;
  c += (hash(uv * uRes + fract(uTime)) - 0.5) * 0.022;
  color = vec4(c, 1.0);
}`;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * A folded paper bird, drawn in profile towards the viewer so its shape always reads.
 * `flap` is the wing angle; each triangle carries a made-up normal, which gives the folds their shades.
 */
export function birdMesh(at: Vec3, heading: Vec3, flap: number, size: number, viewer: Vec3) {
  const view = unit(sub(viewer, at));
  const right = unit(cross([0, 1, 0], view));
  const upright = cross(view, right);
  const h = unit(heading);
  const along = dot(h, view);
  // The direction of flight as seen on screen, leaning left when it comes straight at us.
  const e1 = unit([0, 1, 2].map((i) => h[i] - view[i] * along - right[i] * 0.3) as Vec3);
  let e2 = unit(cross(view, e1));
  if (dot(e2, upright) < 0) e2 = [-e2[0], -e2[1], -e2[2]];
  const p = (x: number, y: number, depth = 0): Vec3 => [0, 1, 2].map((i) => at[i] + (e1[i] * x + e2[i] * y + view[i] * depth) * size) as Vec3;
  const lift = Math.sin(flap), reach = Math.cos(flap);
  const lit: Vec3 = [-0.4, 0.8, 0.45], soft: Vec3 = [0.5, 0.45, 0.74], deep: Vec3 = [0.8, -0.2, 0.55];
  const folds: [Vec3, Vec3, Vec3, Vec3][] = [
    // Far wing, body, neck, head, tail, then the near wing on top.
    [p(0.16, 0.02, -0.04), p(0.04, 0.66 * lift + 0.12, -0.04), p(-0.1, 0.01, -0.04), deep],
    [p(0.3, 0.0), p(0.0, 0.07), p(-0.24, 0.02), lit],
    [p(0.3, 0.0), p(-0.24, 0.02), p(0.0, -0.14), soft],
    [p(0.14, -0.02, 0.01), p(0.45, 0.25, 0.01), p(0.3, -0.01, 0.01), lit],
    [p(0.45, 0.25, 0.02), p(0.58, 0.17, 0.02), p(0.41, 0.18, 0.02), soft],
    [p(-0.12, 0.02, 0.01), p(-0.54, 0.24, 0.01), p(-0.2, -0.04, 0.01), soft],
    [p(0.17, 0.03, 0.05), p(-0.2 - 0.18 * reach, 0.86 * lift, 0.05), p(-0.14, 0.0, 0.05), lit],
  ];
  const out: number[] = [];
  for (const [a, b, c, shade] of folds) out.push(...a, ...shade, ...b, ...shade, ...c, ...shade);
  return new Float32Array(out);
}

export function createEngine(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;

  function compile(vertex: string, fragment: string) {
    const g = gl!;
    const program = g.createProgram()!;
    for (const [type, source] of [[g.VERTEX_SHADER, vertex], [g.FRAGMENT_SHADER, fragment]] as const) {
      const shader = g.createShader(type)!;
      g.shaderSource(shader, source);
      g.compileShader(shader);
      if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(shader) ?? "Shader did not compile");
      g.attachShader(program, shader);
    }
    g.linkProgram(program);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(program) ?? "Program did not link");
    const places = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!places.has(name)) places.set(name, g.getUniformLocation(program, name));
      return places.get(name)!;
    };
    return {
      program,
      use: () => g.useProgram(program),
      f(name: string, a: number, b?: number, c?: number) {
        if (b === undefined) g.uniform1f(at(name), a);
        else if (c === undefined) g.uniform2f(at(name), a, b);
        else g.uniform3f(at(name), a, b, c);
      },
      floats: (name: string, v: Float32Array) => g.uniform1fv(at(name), v),
      matrix: (name: string, v: Float32Array) => g.uniformMatrix4fv(at(name), false, v),
      texture(name: string, slot: number, texture: WebGLTexture) {
        g.activeTexture(g.TEXTURE0 + slot);
        g.bindTexture(g.TEXTURE_2D, texture);
        g.uniform1i(at(name), slot);
      },
    };
  }

  type Shader = ReturnType<typeof compile>;
  let sky: Shader, leaf: Shader, bark: Shader, fly: Shader, spark: Shader, bird: Shader, bright: Shader, blur: Shader, final: Shader;
  try {
    sky = compile(SCREEN_VERT, SKY_FRAG);
    leaf = compile(LEAF_VERT, LEAF_FRAG);
    bark = compile(BARK_VERT, BARK_FRAG);
    fly = compile(FLY_VERT, FLY_FRAG);
    spark = compile(SPARK_VERT, SPARK_FRAG);
    bird = compile(BIRD_VERT, BIRD_FRAG);
    bright = compile(SCREEN_VERT, BRIGHT_FRAG);
    blur = compile(SCREEN_VERT, BLUR_FRAG);
    final = compile(SCREEN_VERT, FINAL_FRAG);
  } catch (problem) {
    console.error(problem);
    return null;
  }

  const buffer = (data: Float32Array) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const leafCorners = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const barkCorners = buffer(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]));
  const empty = gl.createVertexArray()!;

  function instanced(corners: WebGLBuffer, data: Float32Array, vectors: number) {
    const g = gl!;
    const vao = g.createVertexArray()!;
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, corners);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    const own = buffer(data);
    for (let i = 0; i < vectors; i++) {
      g.enableVertexAttribArray(i + 1);
      g.vertexAttribPointer(i + 1, 4, g.FLOAT, false, vectors * 16, i * 16);
      g.vertexAttribDivisor(i + 1, 1);
    }
    g.bindVertexArray(null);
    return { vao, own, count: data.length / (vectors * 4) };
  }
  type Instances = ReturnType<typeof instanced>;
  const sets = new Map<string, { bark: Instances; leaf: Instances }>();

  const flies = gl.createVertexArray()!;
  gl.bindVertexArray(flies);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  buffer(new Float32Array(Array.from({ length: 90 * 4 }, rand)));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

  const trail = gl.createVertexArray()!;
  gl.bindVertexArray(trail);
  const trailData = buffer(new Float32Array(4));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

  const wings = gl.createVertexArray()!;
  gl.bindVertexArray(wings);
  const wingData = buffer(new Float32Array(6));
  for (const [i, offset] of [[0, 0], [1, 12]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, offset);
  }
  gl.bindVertexArray(null);

  function surface(w: number, h: number, depth: boolean) {
    const g = gl!;
    const texture = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, texture);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const fbo = g.createFramebuffer()!;
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, texture, 0);
    let rbo: WebGLRenderbuffer | null = null;
    if (depth) {
      rbo = g.createRenderbuffer();
      g.bindRenderbuffer(g.RENDERBUFFER, rbo);
      g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, w, h);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, rbo);
    }
    return { w, h, fbo, texture, free: () => { g.deleteFramebuffer(fbo); g.deleteTexture(texture); g.deleteRenderbuffer(rbo); } };
  }

  function smoothSurface(w: number, h: number) {
    const g = gl!;
    const samples = Math.min(4, g.getParameter(g.MAX_SAMPLES) as number);
    const fbo = g.createFramebuffer()!;
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    const buffers = [[g.RGBA8, g.COLOR_ATTACHMENT0], [g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT]].map(([format, slot]) => {
      const rbo = g.createRenderbuffer()!;
      g.bindRenderbuffer(g.RENDERBUFFER, rbo);
      g.renderbufferStorageMultisample(g.RENDERBUFFER, samples, format, w, h);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, slot, g.RENDERBUFFER, rbo);
      return rbo;
    });
    return { w, h, fbo, free: () => { g.deleteFramebuffer(fbo); buffers.forEach((b) => g.deleteRenderbuffer(b)); } };
  }

  const makeTargets = (w: number, h: number) => {
    const small = (n: number, d: number) => Math.max(1, Math.round(n / d));
    return {
      w, h,
      main: smoothSurface(w, h),
      scene: surface(w, h, false),
      mirror: surface(small(w, 2), small(h, 2), true),
      glowA: surface(small(w, 4), small(h, 4), false),
      glowB: surface(small(w, 4), small(h, 4), false),
      hazeA: surface(small(w, 10), small(h, 10), false),
      hazeB: surface(small(w, 10), small(h, 10), false),
    };
  };
  let targets: ReturnType<typeof makeTargets> | null = null;
  const freeTargets = () => targets && [targets.main, targets.scene, targets.mirror, targets.glowA, targets.glowB, targets.hazeA, targets.hazeB].forEach((t) => t.free());

  const viewProj = new Float32Array(16);
  let eye: Vec3 = [0, 1, 9], forward: Vec3 = [0, 0, -1], right: Vec3 = [1, 0, 0], up: Vec3 = [0, 1, 0], shift = [0, 0];

  function aim(camera: Camera, aspect: number) {
    const z = unit(sub(camera.eye, camera.target));
    const x = unit(cross([0, 1, 0], z));
    const y = cross(z, x);
    const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, camera.eye), -dot(y, camera.eye), -dot(z, camera.eye), 1];
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const near = 0.2, far = 220;
    const proj = [1 / tan / aspect, 0, 0, 0, 0, 1 / tan, 0, 0, -camera.shiftX, -camera.shiftY, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) viewProj[c * 4 + r] = proj[r] * view[c * 4] + proj[4 + r] * view[c * 4 + 1] + proj[8 + r] * view[c * 4 + 2] + proj[12 + r] * view[c * 4 + 3];
    eye = camera.eye;
    forward = [-z[0], -z[1], -z[2]];
    right = [x[0] * tan * aspect, x[1] * tan * aspect, x[2] * tan * aspect];
    up = [y[0] * tan, y[1] * tan, y[2] * tan];
    shift = [camera.shiftX, camera.shiftY];
  }

  function drawSky(frame: Frame, mirrorPass: boolean, w: number, h: number) {
    const g = gl!, t = targets!;
    sky.use();
    sky.f("uEye", ...eye); sky.f("uForward", ...forward); sky.f("uRight", ...right); sky.f("uUp", ...up);
    sky.f("uShift", shift[0], shift[1]); sky.f("uRes", w, h);
    sky.f("uTime", frame.time); sky.f("uGold", frame.gold); sky.f("uStorm", frame.storm); sky.f("uMirrorPass", mirrorPass ? 1 : 0);
    if (!mirrorPass) sky.texture("uReflection", 0, t.mirror.texture);
    else { g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, null); }
    g.bindVertexArray(empty);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  function drawPlants(frame: Frame, mirror: number) {
    const g = gl!;
    for (const [shader, part] of [[bark, "bark"], [leaf, "leaf"]] as const) {
      shader.use();
      shader.matrix("uViewProj", viewProj);
      shader.f("uEye", ...eye);
      shader.f("uMirror", mirror);
      shader.f("uTime", frame.time); shader.f("uWind", frame.wind); shader.f("uStorm", frame.storm); shader.f("uGold", frame.gold);
      shader.floats("uGrow", frame.grow);
      if (part === "bark") shader.f("uReach", frame.reach);
      else { shader.f("uShed", frame.shed); shader.f("uHover", frame.hover); shader.f("uFocus", frame.focus); }
      for (const name of frame.sets) {
        const item = sets.get(name)?.[part];
        if (!item?.count) continue;
        g.bindVertexArray(item.vao);
        g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, item.count);
      }
    }
  }

  function render(frame: Frame, size?: [number, number]) {
    const g = gl!;
    const ratio = Math.min(window.devicePixelRatio || 1, canvas.clientWidth < 760 ? 1.5 : 1.75);
    const w = size?.[0] ?? Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = size?.[1] ?? Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!targets || targets.w !== w || targets.h !== h) { freeTargets(); targets = makeTargets(w, h); }
    const t = targets;
    aim(frame.camera, w / h);

    // The reflection: the same view of an upside-down world.
    g.bindFramebuffer(g.FRAMEBUFFER, t.mirror.fbo);
    g.viewport(0, 0, t.mirror.w, t.mirror.h);
    g.clear(g.DEPTH_BUFFER_BIT);
    g.disable(g.DEPTH_TEST);
    drawSky(frame, true, t.mirror.w, t.mirror.h);
    g.enable(g.DEPTH_TEST);
    drawPlants(frame, -1);

    g.bindFramebuffer(g.FRAMEBUFFER, t.main.fbo);
    g.viewport(0, 0, w, h);
    g.clear(g.DEPTH_BUFFER_BIT);
    g.disable(g.DEPTH_TEST);
    drawSky(frame, false, w, h);
    g.enable(g.DEPTH_TEST);
    g.enable(g.SAMPLE_ALPHA_TO_COVERAGE);
    drawPlants(frame, 1);
    g.disable(g.SAMPLE_ALPHA_TO_COVERAGE);

    if (frame.bird) {
      bird.use();
      bird.matrix("uViewProj", viewProj);
      g.bindVertexArray(wings);
      g.bindBuffer(g.ARRAY_BUFFER, wingData);
      g.bufferData(g.ARRAY_BUFFER, frame.bird, g.DYNAMIC_DRAW);
      g.drawArrays(g.TRIANGLES, 0, frame.bird.length / 6);
    }

    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE);
    g.depthMask(false);
    fly.use();
    fly.matrix("uViewProj", viewProj);
    fly.f("uTime", frame.time); fly.f("uStorm", frame.storm); fly.f("uPixel", h / 800); fly.f("uCentre", frame.camera.target[0]);
    g.bindVertexArray(flies);
    g.drawArrays(g.POINTS, 0, 90);
    if (frame.sparks) {
      // Sparks shine through the leaves, so the trail is never lost in the crown.
      g.disable(g.DEPTH_TEST);
      spark.use();
      spark.matrix("uViewProj", viewProj);
      spark.f("uPixel", h / 800);
      g.bindVertexArray(trail);
      g.bindBuffer(g.ARRAY_BUFFER, trailData);
      g.bufferData(g.ARRAY_BUFFER, frame.sparks, g.DYNAMIC_DRAW);
      g.drawArrays(g.POINTS, 0, frame.sparks.length / 4);
    }
    g.depthMask(true);
    g.disable(g.BLEND);
    g.disable(g.DEPTH_TEST);

    g.bindFramebuffer(g.READ_FRAMEBUFFER, t.main.fbo);
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER, t.scene.fbo);
    g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT, g.NEAREST);

    g.bindVertexArray(empty);
    const pass = (shader: Shader, from: WebGLTexture, to: { fbo: WebGLFramebuffer; w: number; h: number }, dx: number, dy: number) => {
      g.bindFramebuffer(g.FRAMEBUFFER, to.fbo);
      g.viewport(0, 0, to.w, to.h);
      shader.use();
      shader.texture("uTex", 0, from);
      shader.f("uStep", dx, dy);
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
    pass(bright, t.scene.texture, t.glowA, 1 / w, 1 / h);
    pass(blur, t.glowA.texture, t.glowB, 1 / t.glowA.w, 0);
    pass(blur, t.glowB.texture, t.glowA, 0, 1 / t.glowA.h);
    pass(blur, t.glowA.texture, t.hazeA, 1 / t.hazeA.w, 0);
    pass(blur, t.hazeA.texture, t.hazeB, 0, 1 / t.hazeB.h);

    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, w, h);
    final.use();
    final.texture("uScene", 0, t.scene.texture);
    final.texture("uGlow", 1, t.glowA.texture);
    final.texture("uHaze", 2, t.hazeB.texture);
    final.f("uRes", w, h); final.f("uTime", frame.time); final.f("uStorm", frame.storm);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  const drop = (name: string) => {
    const old = sets.get(name);
    if (!old) return;
    for (const item of [old.bark, old.leaf]) { gl.deleteVertexArray(item.vao); gl.deleteBuffer(item.own); }
    sets.delete(name);
  };

  return {
    load(name: string, plant: { branches: Float32Array; leaves: Float32Array }) {
      drop(name);
      sets.set(name, { bark: instanced(barkCorners, plant.branches, 3), leaf: instanced(leafCorners, plant.leaves, 4) });
    },
    has: (name: string) => sets.has(name),
    render,
    /** Where a point in the scene falls on the page, in CSS pixels. */
    project(x: number, y: number, z: number): [number, number] | null {
      const m = viewProj;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0) return null;
      const nx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, ny = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      return [(nx * 0.5 + 0.5) * canvas.clientWidth, (0.5 - ny * 0.5) * canvas.clientHeight];
    },
    /** A point at `distance` in front of the camera, at a given spot on the screen (-1 to 1). */
    unproject(nx: number, ny: number, distance: number): Vec3 {
      return [0, 1, 2].map((i) => eye[i] + (forward[i] + right[i] * (nx - shift[0]) + up[i] * (ny - shift[1])) * distance) as Vec3;
    },
    /** Renders one frame at an exact size and returns it as a PNG. */
    snapshot(frame: Frame, width: number, height: number) {
      render(frame, [width, height]);
      return canvas.toDataURL("image/png");
    },
    destroy() {
      freeTargets();
      for (const name of [...sets.keys()]) drop(name);
      for (const shader of [sky, leaf, bark, fly, spark, bird, bright, blur, final]) gl.deleteProgram(shader.program);
    },
  };
}
