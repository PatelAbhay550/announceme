import { Redis } from '@upstash/redis';
import Link from 'next/link';
import { parseAlerts, type Alert } from '@/lib/alerts';
import { DegradedState, EmptyState } from '@/components/states';
import { Timeline } from '@/components/timeline';

/**
 * Kept on purpose. This is what makes the feed refresh at all: `lrange` is
 * not a `fetch()`, so it does not opt the route into dynamic rendering. The
 * page is prerendered at build time and re-rendered at most every 60s —
 * without this window the build-time snapshot would be served forever.
 */
export const revalidate = 60;

export default async function HomePage() {
  let alerts: Alert[] = [];
  let degraded = false;

  try {
    // Redis ranges are inclusive: 0..9 returns 10 entries, not 11.
    const raw = await Redis.fromEnv().lrange('recent_reset_alerts', 0, 9);
    alerts = parseAlerts(raw as unknown[]);
  } catch {
    // Missing Upstash env vars or a transient outage should degrade
    // gracefully rather than 500 the whole page.
    degraded = true;
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 font-sans">
      <header className="mb-8 flex items-start justify-between gap-4 border-b border-black/10 pb-5 dark:border-white/10">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            ChatGPT Reset Tracker
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Monitoring @thsottiaux &amp; @sama for global limit and banked resets
          </p>
        </div>

        {alerts.length > 0 && (
          <span className="shrink-0 rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {alerts.length} {alerts.length === 1 ? 'reset' : 'resets'}
          </span>
        )}
      </header>

      <nav className="mb-6 flex gap-2 text-xs font-medium">
        <span className="rounded-full bg-zinc-900 px-3 py-1 text-white dark:bg-zinc-100 dark:text-zinc-900">
          Resets
        </span>
        <Link
          href="/rahul-gandhi"
          className="rounded-full px-3 py-1 text-zinc-600 ring-1 ring-black/10 transition hover:bg-zinc-50 dark:text-zinc-300 dark:ring-white/15 dark:hover:bg-zinc-900"
        >
          Rahul Gandhi
        </Link>
      </nav>

      {degraded ? (
        <DegradedState />
      ) : alerts.length === 0 ? (
        <EmptyState
          title="No limit resets logged yet"
          hint="New alerts appear here within a minute of being detected."
        />
      ) : (
        <Timeline alerts={alerts} />
      )}
    </main>
  );
}
