/**
 * Shared types and parsing for the Redis-backed timelines.
 *
 * Both `recent_reset_alerts` (home) and `rahul_gandhi_tweets` (the profile
 * route) use the same record shape, so the sanitiser and the parser live here
 * instead of being duplicated per route.
 */

export type Alert = {
  handle: string;
  date: string;
  text: string;
  link?: string;
  images: string[];
};

const MAX_IMAGES = 4;

/**
 * Image URLs come out of Redis and are therefore untrusted. Only absolute
 * `https://` URLs are allowed through: a `javascript:` or `data:` value in
 * `src` would otherwise be honoured by the browser, and a protocol-relative
 * `//host/x.png` would slip past a naive `startsWith('http')` check.
 *
 * Accepts both the current `images: string[]` shape and a legacy single
 * `image` string, then de-duplicates and caps the result.
 */
export function safeImages(...sources: unknown[]): string[] {
  const out: string[] = [];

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
export function parseAlerts(raw: unknown[]): Alert[] {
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
export function timeAgo(iso: string): string {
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
export function handleLabel(handle: string): string {
  return handle.startsWith('@') ? handle : `@${handle}`;
}

/** First letter of the handle, used for the avatar monogram. */
export function initialFor(handle: string): string {
  const bare = handleLabel(handle).replace('@', '').trim();
  return bare.charAt(0).toUpperCase() || '?';
}
