/** A mountain skyline for the bottom of a header. The last ridge is the page colour, so the page rises out of the mountains. */
const W = 1440, H = 150;

function ridge(seed: number, base: number, rise: number) {
  const points: string[] = [];
  for (let x = 0; x <= W; x += 24) {
    const t = x / W;
    const y = base - rise * (0.5 + 0.28 * Math.sin(t * 5.1 + seed) + 0.2 * Math.sin(t * 11.3 + seed * 2.1) + 0.12 * Math.sin(t * 23.7 + seed * 3.7));
    points.push(`${x} ${y.toFixed(1)}`);
  }
  return points;
}

export function Ridge() {
  const far = ridge(1.2, 120, 70), mid = ridge(3.4, 138, 62), near = ridge(5.9, 152, 48);
  const area = (points: string[]) => `M0 ${H} L${points.join(" L")} L${W} ${H}Z`;
  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-24 w-full md:h-36">
      <path d={area(far)} fill="#ffffff" fillOpacity=".14" />
      <path d={`M${far.join(" L")}`} fill="none" stroke="#ffffff" strokeOpacity=".75" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={area(mid)} fill="#1b2128" fillOpacity=".45" />
      <path d={`M${mid.join(" L")}`} fill="none" stroke="#ffffff" strokeOpacity=".4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={area(near)} fill="rgb(var(--canvas))" />
    </svg>
  );
}
