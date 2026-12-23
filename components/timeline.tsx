import type { ReactNode } from 'react';
import { handleLabel, initialFor, timeAgo, type Alert } from '@/lib/alerts';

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

/**
 * The author's avatar is only known on routes that read a profile (the feed
 * route). The home page has no profile to read, so it passes nothing and the
 * monogram stays. Anything that is not absolute https: is ignored rather than
 * handed to src.
 */
function avatarSrc(url: string | null | undefined): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}

export function AlertCard({ alert, avatar }: { alert: Alert; avatar?: string | null }) {
  const handle = handleLabel(alert.handle);
  const src = avatarSrc(avatar);

  return (
    <li className="group rounded-2xl bg-white p-5 ring-1 ring-black/5 transition duration-200 hover:shadow-lg hover:shadow-black/5 hover:ring-black/15 dark:bg-zinc-900 dark:ring-white/10 dark:hover:shadow-black/40 dark:hover:ring-white/20">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {src ? (
            /* eslint-disable-next-line @next/next/no-img-element -- remote host is not known ahead of time */
            <img
              src={src}
              alt=""
              width={32}
              height={32}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15"
            />
          ) : (
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold uppercase text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {initialFor(alert.handle)}
            </span>
          )}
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
}

export function Timeline({
  alerts,
  avatar,
}: {
  alerts: Alert[];
  avatar?: string | null;
}) {
  return (
    <ul className="space-y-3">
      {alerts.map((alert) => (
        <AlertCard
          key={`${alert.handle}-${alert.date}-${alert.text.slice(0, 24)}`}
          alert={alert}
          avatar={avatar}
        />
      ))}
    </ul>
  );
}
