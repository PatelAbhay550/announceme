# ChatGPT Reset Tracker

A small Next.js app that renders recent ChatGPT limit / banked-reset announcements from
[`@thsottiaux`](https://x.com/thsottiaux) and [`@sama`](https://x.com/sama) as a live feed,
alongside a profile page for [`@RahulGandhi`](https://x.com/RahulGandhi).

## Routes

| Route           | Source                        | Shows                                            |
| --------------- | ----------------------------- | ------------------------------------------------ |
| `/`             | Redis list `recent_reset_alerts` | 10 newest reset announcements                  |
| `/rahul-gandhi` | RSS bridge, `xitter.gq`       | Profile header plus the posts the feed exposes    |

## How it works

`/` is a server component that reads its key from Upstash Redis (newest first) and renders the
entries as cards. The shared parser, sanitiser and card components live in `lib/alerts.ts`,
`components/timeline.tsx` and `components/states.tsx`, so the two routes cannot drift apart.

Both pages are statically generated and revalidated **every 60 seconds** via
`export const revalidate = 60`. This is load-bearing: without the revalidate window the
build-time snapshot would be served forever.

If Redis is unreachable or the Upstash environment variables are missing, `/` renders a
degraded notice instead of a 500.

### The `/rahul-gandhi` route

X has no public read API, so both the header and the post list come from the third-party RSS
bridge in front of the account (`https://xitter.gq/rahulgandhi/rss`) in `lib/xitter.ts`. One
request supplies everything:

| Feed element                                       | Becomes                        |
| -------------------------------------------------- | ------------------------------ |
| channel `<title>` (`Rahul Gandhi / @RahulGandhi`)   | name and handle                |
| channel `<description>`                             | bio (bridge suffix stripped)   |
| channel `<image><url>`                              | avatar                         |
| `<item>` `<description>` `<p>` paragraphs           | post text, newline-joined      |
| `<item>` `<img src>`                                | `images[]`                     |
| `<item>` `<link>`                                   | "Open on X"                    |
| `<item>` `<pubDate>`                                | RFC 822 → ISO 8601             |

Posts are sorted newest first — the bridge puts a pinned item at the top regardless of its
age. The `Pinned: ` marker the bridge prepends to `<title>` is not in the description, so
bodies are read from `<description>`.

**Nothing about the account is hardcoded.** The avatar in particular is read rather than pinned:
a `pbs.twimg.com/profile_images/` URL embeds an upload id, so a constant would go stale the
moment the account changed its photo. The fallback profile (name, handle, monogram avatar)
exists only so a bridge outage degrades the header instead of blanking the page.

The request is cached for 60s to match the route's revalidate, and bounded by an 8s timeout.
`failed` is set both on a non-200/timeout **and** on a 200 whose `<items>` no longer yield any
readable post — a shape change is as bad as an outage, and reporting "no posts collected" would
hide it.

## Data contract

Only `/` reads from Redis. Each list entry may be either a JSON string or an object. Records that
cannot be parsed, or that have no string `text`, are skipped rather than crashing the render.

| Field    | Type     | Required | Notes                                             |
| -------- | -------- | -------- | ------------------------------------------------- |
| `text`   | string   | yes      | Body of the post                                  |
| `handle` | string   | no       | With or without a leading `@`                      |
| `date`   | string   | no       | ISO 8601; defaults to now if missing               |
| `link`   | string   | no       | Rendered as an "Open on X" link                    |
| `images` | string[] | no       | Up to 4 `https://` URLs; rendered below the text   |

`image` (a single string) is accepted as a legacy alias for `images`. URLs that are not
absolute `https://` are dropped before reaching `src`. The same `Alert` shape is what
`lib/xitter.ts` produces from the RSS feed, so both routes render through one card component.

## Environment

| Variable                   | Used by             |
| -------------------------- | ------------------- |
| `UPSTASH_REDIS_REST_URL`   | `Redis.fromEnv()`   |
| `UPSTASH_REDIS_REST_TOKEN` | `Redis.fromEnv()`   |

Only `/` needs these. `/rahul-gandhi` renders without any environment configuration.

## Local development

```bash
npm install
npm run dev     # http://localhost:3000
npm run build    # production build
npm run lint
```

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · `@upstash/redis`

## Known gaps

- **`/` has no writer in this repository.** Nothing here pushes to `recent_reset_alerts`; that
  feed is populated by something outside the repo. Until that ingest path is located or built,
  the home route renders its empty state.
- **The profile feed is a third-party bridge.** `xitter.gq` is unaffiliated with X and could
  change shape or disappear. Parsing is deliberately shallow, every failure path returns the
  fallback profile, and only the most recent items are exposed — there is no pagination, so
  "all posts" means "what the feed currently returns".
- **Post links point at `xitter.gq`**, not `x.com`, because that is what the feed emits. The
  card CTA still reads "Open on X".
- **No Telegram integration in this repository.** An earlier version of the empty-state copy
  claimed notifications were active; that claim has been removed.
- `rss-parser` is a dependency that is still unused — the feed is parsed with a small
  hand-rolled reader in `lib/xitter.ts` to avoid pinning a parser to one bridge's quirks.
