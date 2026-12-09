import { Ridge } from "@/components/ridge";

/** Shared frame for the inner pages: a title band with mountains, then the content. */
export function PageShell({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen pb-20">
      <div className="band-sky relative overflow-hidden text-onband">
        <div aria-hidden className="absolute -bottom-10 right-[10%] size-44 rounded-full bg-[radial-gradient(circle,#fff3dc,#f0a63a_55%,rgba(240,166,58,0)_71%)] opacity-90 md:size-64" />
        <div className="relative mx-auto max-w-7xl px-5 pb-32 pt-14 md:px-8 md:pb-40">
          <h1 className="rise max-w-3xl text-4xl md:text-6xl">{title}</h1>
          <p className="rise mt-4 max-w-xl text-base text-onband/80 [animation-delay:.1s]">{intro}</p>
        </div>
        <Ridge />
      </div>
      <div className="rise relative mx-auto -mt-6 max-w-7xl px-5 [animation-delay:.18s] md:px-8">{children}</div>
      <p className="mx-auto mt-14 max-w-7xl px-5 text-xs text-muted md:px-8">
        Mutual fund investments are subject to market risks. Fundscope is a research tool, not investment advice.
      </p>
    </main>
  );
}
