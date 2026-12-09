"use client";
import { useEffect, useRef } from "react";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** 0 before `a`, 1 after `b`, linear in between. */
export const range = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Height of the site header that stays pinned above the landing sections. */
export const headerHeight = () => document.querySelector("header")?.getBoundingClientRect().height ?? 0;

/** Progress through a tall section whose content is pinned below the header: 0 at its start, 1 at its end. */
export function progressOf(el: HTMLElement) {
  const box = el.getBoundingClientRect();
  const top = headerHeight();
  return clamp((top - box.top) / Math.max(1, box.height - (window.innerHeight - top)));
}

/** Calls `fn` on every animation frame. `dt` is seconds since the last frame. */
export function useFrame(fn: (time: number, dt: number) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      latest.current(now / 1000, dt);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}

/** Adds data-in to every [data-reveal] element inside the returned ref once it is on screen. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.setAttribute("data-in", ""); seen.unobserve(entry.target); }
    }, { threshold: 0.25 });
    ref.current?.querySelectorAll("[data-reveal]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  return ref;
}
