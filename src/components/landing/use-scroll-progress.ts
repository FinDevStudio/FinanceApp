"use client";
import { RefObject, useEffect, useState } from "react";

/** 0 when the section's top reaches the top of the screen, 1 when its bottom reaches the bottom. */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      const travel = box.height - window.innerHeight;
      setProgress(Math.min(1, Math.max(0, -box.top / Math.max(1, travel))));
    };
    const queue = () => { frame ||= requestAnimationFrame(read); };
    read();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, [ref]);
  return progress;
}
