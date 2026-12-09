import Link from "next/link";

const designs = [
  { slug: "molten", name: "Molten", look: "Wine red and real-looking 3D gold", feel: "Premium and cinematic", try: "Move the mouse, click the gold, drag the pretend price." },
  { slug: "peaks", name: "Peaks", look: "Fly over mountains made of one-year fund returns", feel: "Data as scenery", try: "Scroll to fly, click a ridge, pick a fund and click its chart." },
  { slug: "pop", name: "Pop", look: "Bright, bouncy and full of things to throw", feel: "Playful and young", try: "Throw the coins, press Shake it, flip the coin, hold the last button." },
  { slug: "vault", name: "Vault", look: "A bank vault that unlocks and swings open as you scroll", feel: "Safe, rich and black and gold", try: "Scroll to open the door, change the grams of gold, open a deposit box." },
  { slug: "city", name: "Market City", look: "A night city where each lit tower is a fund and its height is its return", feel: "Big and alive", try: "Switch between 1 and 5 years, tap a tower, fly to the gold exchange." },
  { slug: "terminal", name: "3D Terminal", look: "A bright studio where a fund's monthly prices stand up as blocks", feel: "Clear and precise", try: "Drag the blue sheet to a price, change fund, drag sideways to turn the chart." },
  { slug: "rupee", name: "Rupee Machine", look: "Thousands of gold coins that become a rupee sign, a chart, a bell and a galaxy", feel: "Joyful and unmistakably Indian", try: "Brush the coins with the mouse, scroll slowly, pick a fund, slide the grams." },
];

export default function Concepts() {
  return (
    <main className="min-h-screen bg-night px-5 py-14 text-white md:px-10">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-4xl font-bold md:text-6xl">Pick a landing page</h1>
        <p className="mt-3 max-w-xl text-white/70">Open each one, scroll to the end and click things. Your current home page has not changed.</p>
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
