/**
 * Profile metadata for `/rahul-gandhi`.
 *
 * X has no public read API, so the name, bio and avatar are read from the
 * third-party RSS bridge that fronts the account. Nothing is hardcoded except
 * FALLBACK, which exists only so a bridge outage degrades the header to a
 * monogram instead of blanking the page.
 *
 * The avatar is deliberately *not* a constant: `pbs.twimg.com/profile_images/`
 * URLs embed an upload id, so they change whenever the account changes its
 * photo. A pinned string would go stale silently and render a broken image.
 *
 * Nothing here throws into the render.
 */

export type Profile = {
  name: string;
  handle: string;
  bio: string | null;
  avatar: string | null;
  profileUrl: string;
};

const FEED_URL = 'https://xitter.gq/rahulgandhi/rss';

/** Last resort only: reached when the bridge is down, slow or reshaped. */
const FALLBACK: Profile = {
  name: 'Rahul Gandhi',
  handle: '@RahulGandhi',
  bio: null,
  avatar: null,
  profileUrl: 'https://x.com/RahulGandhi',
};

/** Decode the handful of XML entities the bridge actually emits. */
function decodeEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    // `&amp;` must be last: decoding it first would turn `&amp;lt;` into
    // `&lt;` and then into a literal `<`.
    .replace(/&amp;/g, '&')
    // Any markup inside a value (item descriptions carry HTML) collapses to
    // spaces so the result is safe as a text node.
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Inner text of the first `<tag>…</tag>`, entity-decoded. */
function readTag(xml: string, tag: string): string | null {
  // [\s\S] rather than `.` so multi-line values still match.
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  if (!match) return null;

  const text = decodeEntities(match[1]);
  return text.length > 0 ? text : null;
}

/**
 * Channel avatar. Read from inside the `<image>` block rather than scanning
 * the document, where an item-level `<url>` could be matched first.
 */
function readAvatar(xml: string): string | null {
  const block = /<image(?:\s[^>]*)?>([\s\S]*?)<\/image>/i.exec(xml);
  if (!block) return null;

  const url = readTag(block[1], 'url');
  // The value ends up in `src`, so only absolute https: is accepted.
  return url && /^https:\/\//i.test(url) ? url : null;
}

/** Channel titles look like `Rahul Gandhi / @RahulGandhi`. */
function splitTitle(title: string): { name: string; handle: string } | null {
  const parts = title.split('/');
  if (parts.length < 2) return null;

  const name = parts[0].trim();
  const raw = parts[1].trim();
  if (!name || !raw) return null;

  return { name, handle: raw.startsWith('@') ? raw : `@${raw}` };
}

function readBio(xml: string, handle: string): string | null {
  const bio = readTag(xml, 'description');
  if (!bio) return null;

  // The bridge appends "Twitter feed for: @handle." to the channel
  // description. It is redundant next to the handle in the header.
  const trimmed = bio
    .replace(new RegExp(`\\s*Twitter feed for:\\s*${handle}\\.?$`, 'i'), '')
    .trim();

  return trimmed.length > 0 ? trimmed : null;
}

export async function fetchProfile(): Promise<Profile> {
  try {
    const response = await fetch(FEED_URL, {
      headers: { accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' },
      // Profile copy changes rarely. Caching for an hour keeps the third party
      // off the critical path of every 60s revalidate.
      next: { revalidate: 3600 },
      // A hanging third party must not hold the page open.
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) return FALLBACK;

    const xml = await response.text();
    const entitled = splitTitle(readTag(xml, 'title') ?? '') ?? FALLBACK;

    return {
      name: entitled.name,
      handle: entitled.handle,
      bio: readBio(xml, entitled.handle),
      avatar: readAvatar(xml),
      profileUrl: `https://x.com/${entitled.handle.replace('@', '')}`,
    };
  } catch {
    return FALLBACK;
  }
}
