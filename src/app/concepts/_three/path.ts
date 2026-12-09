import * as THREE from "three";

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** How far `p` has travelled from `a` to `b`, from 0 to 1. */
export const range = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const ease = (t: number) => t * t * (3 - 2 * t);

/** How far down the page the reader is, from 0 to 1. */
export const scrolled = () => clamp(window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight));

/** A camera position at one point of the scroll. `shift` slides the subject aside to make room for words. */
export type Key = { p: number; eye: [number, number, number]; look: [number, number, number]; shift: number };

const next = new THREE.Vector3();

/** Places `eye` and `look` for scroll position `p`, and returns the sideways shift. */
export function along(path: Key[], p: number, eye: THREE.Vector3, look: THREE.Vector3) {
  let i = path.findIndex((k) => k.p >= p);
  if (i < 0) i = path.length - 1;
  if (i < 1) i = 1;
  const a = path[i - 1], b = path[i];
  const t = ease(range(p, a.p, b.p));
  eye.set(...a.eye).lerp(next.set(...b.eye), t);
  look.set(...a.look).lerp(next.set(...b.look), t);
  return a.shift + (b.shift - a.shift) * t;
}
