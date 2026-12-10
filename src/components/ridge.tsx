/** A mountain skyline for the bottom of a header. The last ridge is the page colour, so the page rises out of the mountains. */
const W = 1440, H = 150;

function ridge(seed: number, base: number, rise: number) {
  const points: string[] = [];
  const noise = (n: number) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
  for (let x = 0; x <= W; x += 60) {
    const t = x / W;
    // Peaks and valleys alternate, so the skyline reads as mountains and not as waves.
    const y = base - rise * (0.55 + 0.25 * Math.sin(t * 8.4 + seed) + (x % 120 ? 0.2 : -0.08) + 0.8 * noise(x / 60));
    points.push(`${x} ${y.toFixed(1)}`);
  }
  return points;
}

export function Ridge({ className = "h-24 md:h-36" }: { className?: string }) {
  const far = ridge(1.2, 120, 44), mid = ridge(3.4, 136, 38), near = ridge(5.9, 150, 30);
  const area = (points: string[]) => `M0 ${H} L${points.join(" L")} L${W} ${H}Z`;
  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className={`absolute inset-x-0 -bottom-px w-full ${className}`}>
      <path d={area(far)} fill="#ffffff" fillOpacity=".08" />
      <path d={`M${far.join(" L")}`} fill="none" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={area(mid)} fill="#1b2128" fillOpacity=".45" />
      <path d={`M${mid.join(" L")}`} fill="none" stroke="#ffffff" strokeOpacity=".2" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={area(near)} fill="rgb(var(--canvas))" />
    </svg>
  );
}
