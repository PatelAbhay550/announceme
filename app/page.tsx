import { Redis } from '@upstash/redis';
import type { ReactNode } from 'react';

/**
 * Kept on purpose. This is what makes the feed refresh at all: `lrange` is
 * not a `fetch()`, so it does not opt the route into dynamic rendering. The
 * page is prerendered at build time and re-rendered at most every 60s —
 * without this window the build-time snapshot would be served forever.
 */
export const revalidate = 60;

type Alert = {
  handle: string;
  date: string;
  text: string;
  link?: string;
  images: string[];
};

/**
 * Image URLs come out of Redis and are therefore untrusted. Only absolute
 * `https://` URLs are allowed through: a `javascript:` or `data:` value in
 * `src` would otherwise be honoured by the browser, and a protocol-relative
 * `//host/x.png` would slip past a naive `startsWith('http')` check.
 *
 * Accepts both the current `images: string[]` shape and a legacy single
 * `image` string, then de-duplicates and caps the result.
 */
function safeImages(...sources: unknown[]): string[] {
  const out: string[] = [];
  const MAX_IMAGES = 4;

  for (const source of sources) {
    const candidates = Array.isArray(source) ? source : [source];

    for (const candidate of candidates) {
      if (typeof candidate !== 'string') continue;

      const url = candidate.trim();
      if (!/^https:\/\//i.test(url)) continue;
      if (out.includes(url)) continue;

      out.push(url);
      if (out.length === MAX_IMAGES) return out;
    }
  }

  return out;
}

/**
 * Redis entries are untrusted JSON: a single malformed record should not
 * take down the whole page, so unparseable items are skipped.
 */
function parseAlerts(raw: unknown[]): Alert[] {
  const out: Alert[] = [];

  for (const item of raw) {
    try {
      const parsed: unknown = typeof item === 'string' ? JSON.parse(item) : item;

      if (!parsed || typeof parsed !== 'object') continue;

      const record = parsed as Record<string, unknown>;
      if (typeof record.text !== 'string') continue;

      out.push({
        handle: typeof record.handle === 'string' ? record.handle : 'unknown',
        date: typeof record.date === 'string' ? record.date : new Date().toISOString(),
        text: record.text,
        link: typeof record.link === 'string' ? record.link : undefined,
        // `image` is the legacy single-image field; `images` is the current one.
        images: safeImages(record.images, record.image),
      });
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

/** Handles arrive both with and without the leading @. */
function handleLabel(handle: string): string {
  return handle.startsWith('@') ? handle : `@${handle}`;
}

/**
 * Alert text frequently contains a bare URL. Rendered as plain text it has no
 * break opportunities, so a single long link (57+ characters) overflows the
 * card and scrolls the whole page sideways on a phone. Splitting it out lets
 * us wrap it at any character and make it tappable.
 *
 * Note: the test regex is intentionally non-global — reusing a /g regex with
 * .test() is stateful via lastIndex and would alternate true/false.
 */
function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) => {
    if (!/^https?:\/\//.test(part)) {
      return <span key={i}>{part}</span>;
    }

    return (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all text-blue-600 underline underline-offset-2 hover:no-underline dark:text-blue-400"
      >
        {part}
      </a>
    );
  });
}

/**
 * Attached images. A single image keeps its natural aspect ratio; in a grid
 * every cell is forced square so a mixed set still lines up.
 *
 * Plain <img> rather than next/image: the host is whatever the writer stores
 * (pbs.twimg.com today), so next/image would need `remotePatterns` guesses and
 * would throw at runtime for any host not listed.
 */
function AlertImages({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null;

  const single = urls.length === 1;

  return (
    <div className={single ? 'mt-3' : 'mt-3 grid grid-cols-2 gap-2'}>
      {urls.map((url) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open attached image in a new tab"
          className="block overflow-hidden rounded-xl ring-1 ring-black/5 transition duration-200 hover:ring-black/20 dark:ring-white/10 dark:hover:ring-white/25"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- remote host is not known ahead of time */}
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={single ? 'h-auto w-full' : 'aspect-square w-full object-cover'}
          />
        </a>
      ))}
    </div>
  );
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

      {degraded ? (
        <div className="rounded-2xl bg-amber-50 p-6 text-center text-sm text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
          Couldn&apos;t load recent alerts right now. This page refreshes on its
          own, so check back in a moment.
        </div>
      ) : alerts.length === 0 ? (
        <div className="rounded-2xl bg-zinc-50 p-8 text-center ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
            No limit resets logged yet
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            New alerts appear here within a minute of being detected.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {alerts.map((alert) => {
            const handle = handleLabel(alert.handle);

            return (
              <li
                key={`${alert.handle}-${alert.date}-${alert.text.slice(0, 24)}`}
                className="group rounded-2xl bg-white p-5 ring-1 ring-black/5 transition duration-200 hover:shadow-lg hover:shadow-black/5 hover:ring-black/15 dark:bg-zinc-900 dark:ring-white/10 dark:hover:shadow-black/40 dark:hover:ring-white/20"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold uppercase text-white dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      {handle.replace('@', '').charAt(0)}
                    </span>
                    <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {handle}
                    </span>
                  </div>

                  <time
                    dateTime={alert.date}
                    title={new Date(alert.date).toUTCString()}
                    className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400"
                  >
                    {timeAgo(alert.date)}
                  </time>
                </div>

                <p className="text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] text-zinc-700 dark:text-zinc-300">
                  {linkify(alert.text)}
                </p>

                <AlertImages urls={alert.images} />

                {alert.link && (
                  <a
                    href={alert.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
                  >
                    Open on X
                    <svg
                      aria-hidden
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3 w-3 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    >
                      <path d="M7 17 17 7M9 7h8v8" />
                    </svg>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
