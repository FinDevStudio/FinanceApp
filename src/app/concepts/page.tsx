import Link from "next/link";

const designs = [
  { slug: "molten", name: "Molten", look: "Wine red and real-looking 3D gold", feel: "Premium and cinematic", try: "Move the mouse, click the gold, drag the pretend price." },
  { slug: "peaks", name: "Peaks", look: "Fly over mountains made of real fund prices", feel: "Data as scenery", try: "Scroll to fly, click a ridge, click the chart to replay history." },
  { slug: "pop", name: "Pop", look: "Bright, bouncy and full of things to throw", feel: "Playful and young", try: "Throw the coins, press Shake it, flip the coin, hold the last button." },
];

export default function Concepts() {
  return (
    <main className="min-h-screen bg-night px-5 py-14 text-white md:px-10">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-4xl font-bold md:text-6xl">Pick a landing page</h1>
        <p className="mt-3 max-w-xl text-white/70">Open each one, scroll to the end and click things. Your current home page has not changed.</p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {designs.map((d, i) => (
            <Link key={d.slug} href={`/concepts/${d.slug}`} className="group overflow-hidden rounded-3xl border border-white/15 transition-transform hover:-translate-y-2">
              <img src={`/concepts/${d.slug}.jpg`} alt={`First screen of the ${d.name} design`} width={800} height={500} className="aspect-[8/5] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              <div className="relative bg-night p-5">
                <h2 className="text-2xl font-bold">{i + 1}. {d.name}</h2>
                <p className="mt-1 font-semibold text-marigold">{d.feel}</p>
                <p className="mt-2 text-sm text-white/80">{d.look}.</p>
                <p className="mt-3 text-sm text-white/55">{d.try}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
