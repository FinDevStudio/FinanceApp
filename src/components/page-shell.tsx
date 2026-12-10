import { Ridge } from "@/components/ridge";

/** Shared frame for the inner pages: a short title band with mountains, then the content. */
export function PageShell({ title, intro, action, children }: { title: string; intro: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="min-h-screen pb-16">
      <div className="band-sky relative overflow-hidden text-onband">
        <div className="relative z-10 mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-4 px-5 pb-16 pt-8 md:px-8 md:pb-20 md:pt-10">
          <div className="min-w-0">
            <h1 className="max-w-3xl text-3xl md:text-4xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-onband/80 md:text-base">{intro}</p>
          </div>
          {action}
        </div>
        <Ridge className="h-12 md:h-16" />
      </div>
      <div className="relative mx-auto mt-4 max-w-7xl px-5 md:px-8">{children}</div>
      <p className="mx-auto mt-12 max-w-7xl px-5 text-xs text-muted md:px-8">
        Mutual fund investments are subject to market risks. Fundscope is a research tool, not investment advice.
      </p>
    </main>
  );
}
