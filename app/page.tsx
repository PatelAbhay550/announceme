import { Redis } from '@upstash/redis';

export const revalidate = 60;

type Alert = {
  handle: string;
  date: string;
  text: string;
  link?: string;
};

/**
 * Redis entries are untrusted JSON: a single malformed record should not
 * take down the whole page, so unparseable items are skipped.
 */
function parseAlerts(raw: unknown[]): Alert[] {
  const out: Alert[] = [];

  for (const item of raw) {
    try {
      const parsed: unknown = typeof item === 'string' ? JSON.parse(item) : item;

      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as Partial<Alert>).text === 'string'
      ) {
        const alert = parsed as Partial<Alert>;
        out.push({
          handle: typeof alert.handle === 'string' ? alert.handle : 'unknown',
          date: typeof alert.date === 'string' ? alert.date : new Date().toISOString(),
          text: alert.text as string,
          link: typeof alert.link === 'string' ? alert.link : undefined,
        });
      }
    } catch {
      // Skip malformed entry.
    }
  }

  return out;
}

/**
 * Server-rendered timestamps using toLocaleString() showed the server's
 * timezone (UTC on Vercel) with no indication of that. Relative time is
 * unambiguous regardless of where the reader is.
 */
function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'unknown time';

  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;

  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;

  return `${Math.round(hrs / 24)}d ago`;
}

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
    <main className="max-w-2xl mx-auto p-6 font-sans">
      <div className="mb-8 border-b border-black/10 pb-4 dark:border-white/10">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          ChatGPT Reset Tracker
        </h1>
        <p className="text-sm text-zinc-500 mt-1 dark:text-zinc-400">
          Monitoring @thsottiaux &amp; @sama for global limit and banked resets
        </p>
      </div>

      {degraded ? (
        <div className="p-6 rounded-lg text-center text-sm bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
          Couldn&apos;t load recent alerts right now. Retrying automatically.
        </div>
      ) : alerts.length === 0 ? (
        <div className="p-6 rounded-lg text-center text-sm bg-zinc-50 text-zinc-600 ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-white/10">
          No limit resets logged yet. Telegram notifications are active.
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => (
            <div
              key={`${alert.handle}-${alert.date}-${alert.text.slice(0, 24)}`}
              className="p-4 rounded-lg shadow-sm bg-white ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10"
            >
              <div className="flex justify-between items-center text-xs text-zinc-500 mb-2 dark:text-zinc-400">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {alert.handle}
                </span>
                <time
                  dateTime={alert.date}
                  title={new Date(alert.date).toUTCString()}
                  className="tabular-nums"
                >
                  {timeAgo(alert.date)}
                </time>
              </div>
              <p className="text-zinc-800 text-sm whitespace-pre-line dark:text-zinc-300">
                {alert.text}
              </p>
              {alert.link && (
                <a
                  href={alert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-3 text-xs font-medium text-blue-600 hover:underline underline-offset-2 dark:text-blue-400"
                >
                  Open original post on X →
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
