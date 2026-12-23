/**
 * Rahul Gandhi feed.
 *
 * X has no public read API, so both the header and the post list are read from
 * the third-party RSS bridge in front of the account
 * (https://xitter.gq/rahulgandhi/rss). Nothing about the account is hardcoded:
 * name, handle, bio and avatar come from channel-level tags, and every post
 * comes from an <item>.
 *
 * FALLBACK exists only so a bridge outage degrades the header to a monogram and
 * a notice, instead of blanking the page or throwing.
 */

import { safeImages, type Alert } from '@/lib/alerts';

export type Profile = {
  name: string;
  handle: string;
  bio: string | null;
  avatar: string | null;
  profileUrl: string;
};

export type Feed = {
  profile: Profile;
  posts: Alert[];
  /** The bridge was unreachable, refused us, or answered in a shape we cannot read. */
  failed: boolean;
};

const FEED_URL = 'https://xitter.gq/rahulgandhi/rss';

/**
 * The bridge only exposes the most recent items (no pagination), so this is a
 * sanity cap rather than a page size.
 */
const MAX_POSTS = 50;

/** Last resort only: reached when the bridge is down, slow or reshaped. */
const FALLBACK: Profile = {
  name: 'Rahul Gandhi',
  handle: '@RahulGandhi',
  bio: null,
  avatar: null,
  profileUrl: 'https://x.com/RahulGandhi',
};

/** `String.fromCodePoint` throws on out-of-range input, and this parses a feed. */
function fromCodePoint(code: number): string {
  return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : '';
}

/**
 * Decode the entities the bridge emits and collapse any markup to plain text.
 * Used for single-value tags (title, pubDate, dc:creator); post bodies keep
 * their paragraph structure and are handled by `readPostText`.
 */
function decodeEntities(input: string): string {
  return (
    input
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#(\d+);/g, (_, code: string) => fromCodePoint(Number(code)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => fromCodePoint(parseInt(code, 16)))
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      // `&amp;` must be last: decoding it first would turn `&amp;lt;` into
      // `&lt;` and then into a literal `<`.
      .replace(/&amp;/g, '&')
      // Any markup inside a value (item descriptions carry HTML) collapses to
      // spaces so the result is safe as a text node.
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Inner text of the first `<tag>…</tag>`, entity-decoded and tag-stripped. */
function readTag(xml: string, tag: string): string | null {
  // [\s\S] rather than `.` so multi-line values still match.
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  if (!match) return null;

  const text = decodeEntities(match[1]);
  return text.length > 0 ? text : null;
}

/** Inner text of the first `<tag>…</tag>` with its markup left intact. */
function readRawTag(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  return match ? match[1] : null;
}

/**
 * Channel avatar. Read from inside the `<image>` block rather than scanning the
 * document, where an item-level `<url>` could be matched first.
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

/** Split the document into its `<item>` blocks. */
function readItems(xml: string): string[] {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((match) => match[1]);
}

/**
 * Body of a post. The `<description>` holds the full HTML rendering while
 * `<title>` is the same text plus the bridge's `Pinned: ` marker, so the
 * description's paragraphs are preferred and the title is only a fallback.
 */
function readPostText(item: string): string {
  const description = readRawTag(item, 'description');

  if (description) {
    const paragraphs = [...description.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)]
      .map((match) => decodeEntities(match[1]))
      .filter((text) => text.length > 0);

    if (paragraphs.length > 0) return paragraphs.join('\n');

    const flattened = decodeEntities(description);
    if (flattened.length > 0) return flattened;
  }

  return (readTag(item, 'title') ?? '').replace(/^pinned:\s*/i, '').trim();
}

/**
 * Attached media. Photos and video stills both appear as `<img>` inside the
 * description; `safeImages` drops anything that is not absolute https: and
 * caps the count.
 */
function readPostImages(item: string): string[] {
  const description = readRawTag(item, 'description');
  if (!description) return [];

  const urls: string[] = [];
  for (const match of description.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    urls.push(match[1]);
  }

  return safeImages(urls);
}

/** RFC 822 `pubDate` → ISO 8601, or null when unparseable. */
function readPostDate(item: string): string | null {
  const raw = readTag(item, 'pubDate');
  if (!raw) return null;

  const time = new Date(raw).getTime();
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function readPostLink(item: string): string | null {
  const link = readTag(item, 'link');
  return link && /^https:\/\//i.test(link) ? link : null;
}

function readPostHandle(item: string, fallbackHandle: string): string {
  return readTag(item, 'dc:creator') ?? fallbackHandle;
}

function parseProfile(xml: string): Profile {
  const entitled = splitTitle(readTag(xml, 'title') ?? '');
  if (!entitled) return FALLBACK;

  return {
    name: entitled.name,
    handle: entitled.handle,
    bio: readBio(xml, entitled.handle),
    avatar: readAvatar(xml),
    profileUrl: `https://x.com/${entitled.handle.replace('@', '')}`,
  };
}

function parsePosts(xml: string, fallbackHandle: string): Alert[] {
  const posts: Alert[] = [];
  const seen = new Set<string>();

  for (const item of readItems(xml)) {
    const text = readPostText(item);
    // A card with no body is noise; skip it rather than render a blank card.
    if (!text) continue;

    const link = readPostLink(item);
    const key = link ?? text.slice(0, 64);
    if (seen.has(key)) continue;
    seen.add(key);

    posts.push({
      handle: readPostHandle(item, fallbackHandle),
      date: readPostDate(item) ?? new Date().toISOString(),
      text,
      link: link ?? undefined,
      images: readPostImages(item),
    });
  }

  // The bridge puts a pinned post first regardless of its age; sort newest
  // first so the list reads like a timeline.
  posts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return posts.slice(0, MAX_POSTS);
}

export async function fetchFeed(): Promise<Feed> {
  try {
    const response = await fetch(FEED_URL, {
      headers: { accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' },
      // The post list changes constantly, so this window is kept in step with
      // the route's 60s revalidate rather than the hourly one the profile-only
      // lookup used.
      next: { revalidate: 60 },
      // A hanging third party must not hold the page open.
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) return { profile: FALLBACK, posts: [], failed: true };

    const xml = await response.text();
    const profile = parseProfile(xml);
    const posts = parsePosts(xml, profile.handle);

    // A 200 carrying items we could not read means the bridge changed shape.
    // That is the same failure as an outage, and pretending the account has no
    // posts would hide it.
    const failed = posts.length === 0 && /<item[\s>]/i.test(xml);

    return { profile, posts, failed };
  } catch {
    return { profile: FALLBACK, posts: [], failed: true };
  }
}
