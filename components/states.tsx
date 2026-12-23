/**
 * Two visually distinct non-content states. They were previously inlined in
 * the home page; the profile route needs the same pair, so they live here.
 */

export function DegradedState() {
  return (
    <div className="rounded-2xl bg-amber-50 p-6 text-center text-sm text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
      Couldn&apos;t load recent alerts right now. This page refreshes on its
      own, so check back in a moment.
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-8 text-center ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10">
      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
        {title}
      </p>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
    </div>
  );
}
