/** Camera shots, tree sizes and the layout of the grove. Pure maths. */
import { clamp, lerp, range } from "../_lib/motion";
import type { Camera, Vec3 } from "./engine";
import { ground, growPlant, type History } from "./tree";

export type Scene = "hero" | "read" | "price" | "gold" | "ipo" | "forest";
export type Fund = History & { code: string; name: string };
export type Stand = { fund: Fund; x: number; z: number; scale: number };

const FOV = 36;
const TAN = Math.tan((FOV * Math.PI) / 360);

export const totalOf = ({ values }: History) => (values[values.length - 1] / values[0] - 1) * 100;
const yearsOf = ({ dates }: History) => (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 31_557_600_000;
export const spanOf = (history: History) => {
  const years = yearsOf(history);
  return years > 4.9 ? "5 years" : years >= 1.05 ? `${years.toFixed(1)} years` : `${Math.max(1, Math.round(years * 12))} months`;
};
export const signed = (percent: number, digits = 1) => `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(digits)}%`;

/** A better return and a longer life make a bigger tree. */
export const sizeOf = (history: History) =>
  clamp(0.92 + 0.16 * Math.log2(1 + Math.max(-0.7, totalOf(history) / 100)), 0.76, 1.08) * clamp(0.7 + 0.06 * yearsOf(history), 0.76, 1);

/** Rounds a price on the chart to a sensible step. */
export function snapPrice(price: number, values: number[]) {
  const low = Math.min(...values), high = Math.max(...values);
  const step = 10 ** Math.floor(Math.log10((high - low || high) / 100));
  return Number((Math.round(clamp(price, low, high + (high - low) * 0.02) / step) * step).toFixed(4));
}

/** The shot for each part of the page. Wide screens keep the tree to the right of the words. */
export function shot(scene: Scene, aspect: number, progress: number, size: number): Camera {
  const tall = aspect < 0.9;
  const fit = (half: number, near: number) => Math.max(near, half / (TAN * aspect));
  const at = (eye: Vec3, target: Vec3, shiftX: number, shiftY: number): Camera => ({ eye, target, fov: FOV, shiftX: tall ? 0 : shiftX, shiftY });
  const s = size;
  if (scene === "hero") return at([0, 1.3 * s, fit((tall ? 2.35 : 2.95) * s, 8.7 * s)], [0, 1.95 * s, 0], 0.36, tall ? -0.2 : 0.15);
  if (scene === "read") return at([-1.5, 2.1 * s, fit((tall ? 2.3 : 2.5) * s, 7.7 * s)], [0, 2.1 * s, 0], 0.43, tall ? 0.4 : 0.03);
  if (scene === "price") return at([1.2, 1.4 * s, fit((tall ? 2.35 : 2.95) * s, 9.6 * s)], [0, 1.9 * s, 0], 0.36, tall ? -0.07 : 0.22);
  if (scene === "gold") return at([0.9, 1.15 * s, fit((tall ? 2.35 : 2.8) * s, 8.2 * s)], [0, 1.85 * s, 0], 0.34, tall ? 0.28 : 0.02);
  if (scene === "ipo") {
    // On a phone the camera walks along the row as you scroll.
    const x = -30 + (tall ? lerp(-3.8, 3.8, range(progress, 0.08, 0.8)) : 0);
    return at([x, 1.2, tall ? fit(1.5, 7) : fit(5, 8.5)], [x, 0.85, 0], 0, tall ? -0.06 : -0.2);
  }
  return at([0, 3.5, fit(tall ? 3.3 : 4.8, 14)], [0, 1.45, -4], 0, -0.1);
}

/** A portrait of the main tree for the saved picture. */
export const portrait = (size: number): Camera => ({ eye: [0, 1.35 * size, 10.2 * size], target: [0, 1.8 * size, 0], fov: FOV, shiftX: 0, shiftY: -0.05 });

function join(parts: Float32Array[]) {
  const all = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

const SPOTS: [number, number][] = [
  [-4.6, 0.6], [4.8, 0.4], [-7.4, -1.8], [7.6, -2], [-3.4, -4.6], [3.6, -4.8], [-9.6, -5.6], [9.8, -5.4], [-6.4, -7.8], [6.6, -8],
  [0, -9], [-2.8, -11], [3.2, -11.4], [-11, -11], [11.2, -11], [-7, -13.5], [7.4, -13.8], [0.6, -15], [-12.8, -15.5], [12.8, -15.5],
];

/** One small tree for each fund, each on its own island around the main one. */
export function buildForest(funds: Fund[], aspect: number) {
  const squeeze = clamp(aspect / 1.6, 0.42, 1);
  const stands: Stand[] = funds.slice(0, SPOTS.length).map((fund, i) => ({ fund, x: SPOTS[i][0] * squeeze, z: SPOTS[i][1], scale: 0.52 * sizeOf(fund) }));
  const plants = stands.map(({ fund, x, z, scale }) => growPlant(fund, { seed: Number(fund.code), group: 1, scale, x, z, light: true }));
  return {
    stands,
    branches: join(plants.map((p) => p.branches)),
    leaves: join(stands.flatMap((s, i) => [ground(Number(s.fund.code), s.x, s.z, s.scale, 55), plants[i].leaves])),
  };
}

export const STAGES = ["Opens", "Bids", "Closes", "Allotment", "Listing"];
export const sapling = (i: number) => ({ x: -30 + (i - 2) * 1.9, scale: 0.17 + i * 0.11 });

/** Five trees at five ages, for the five steps of an IPO. The last one blossoms. */
export function buildSaplings() {
  const plants = STAGES.map((_, i) => {
    // The last one is at a new high every day, so it is all blossom.
    const values = Array.from({ length: 90 }, (_, d) => (i === 4 ? 100 + d : 97));
    const { x, scale } = sapling(i);
    return growPlant({ dates: values.map(() => "2020-01-01"), values, high: 100 }, { seed: 31 + i, group: 2 + i, scale, x, light: true });
  });
  return {
    branches: join(plants.map((p) => p.branches)),
    leaves: join(plants.flatMap((p, i) => [ground(40 + i, sapling(i).x, 0, 0.36 + sapling(i).scale * 0.6, 70), p.leaves])),
  };
}
