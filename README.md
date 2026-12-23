# ChatGPT Reset Tracker

A small Next.js app that renders recent ChatGPT limit / banked-reset announcements from
[`@thsottiaux`](https://x.com/thsottiaux) and [`@sama`](https://x.com/sama) as a live feed,
alongside a profile page for [`@RahulGandhi`](https://x.com/RahulGandhi).

## Routes

| Route           | Redis list            | Shows                                        |
| --------------- | --------------------- | -------------------------------------------- |
| `/`             | `recent_reset_alerts` | 10 newest reset announcements                |
| `/rahul-gandhi` | `rahul_gandhi_tweets` | Profile header plus up to 50 collected posts |

## How it works

Each page is a server component that reads its key from Upstash Redis (newest first) and renders
the entries as cards. The shared parser, sanitiser and card components live in `lib/alerts.ts`,
`components/timeline.tsx` and `components/states.tsx`, so the two routes cannot drift apart.

Both pages are statically generated and revalidated **every 60 seconds** via
`export const revalidate = 60`. This is load-bearing: `lrange` is not a `fetch()`, so it does
not opt the route into dynamic rendering on its own. Without the revalidate window the
build-time snapshot would be served forever.

If Redis is unreachable or the Upstash environment variables are missing, the read is caught
and the page renders a degraded notice instead of a 500.

### Profile header

`/rahul-gandhi` reads its name, handle, bio and avatar from the account's RSS feed
(`https://xitter.gq/rahulgandhi/rss`) in `lib/xitter.ts`. Channel `<title>` is split into
name and handle, `<description>` supplies the bio, and the avatar comes from the channel's
`<image><url>` block.

Nothing about the account is stored in this repository, which matters for the avatar: a
`pbs.twimg.com/profile_images/` URL embeds an upload id, so a pinned string would go stale the
moment the account changed its photo. The lookup is cached for an hour and bounded by a 5s
timeout; any failure falls back to the name, handle and monogram avatar.

## Data contract

Each list entry may be either a JSON string or an object. Records that cannot be parsed, or
that have no string `text`, are skipped rather than crashing the render.

| Field    | Type     | Required | Notes                                             |
| -------- | -------- | -------- | ------------------------------------------------- |
| `text`   | string   | yes      | Body of the post                                  |
| `handle` | string   | no       | With or without a leading `@`                      |
| `date`   | string   | no       | ISO 8601; defaults to now if missing               |
| `link`   | string   | no       | Rendered as an "Open on X" link                    |
| `images` | string[] | no       | Up to 4 `https://` URLs; rendered below the text   |

`image` (a single string) is accepted as a legacy alias for `images`. URLs that are not
absolute `https://` are dropped before reaching `src`.

## Environment

| Variable               | Used by             |
| ---------------------- | ------------------- |
| `UPSTASH_REDIS_REST_URL`   | `Redis.fromEnv()` |
| `UPSTASH_REDIS_REST_TOKEN` | `Redis.fromEnv()` |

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

- **No writer in this repository.** Nothing here pushes to either Redis list; both feeds are
  populated by something outside it. Until that ingest path is located or built, both routes
  render their empty state — including `/rahul-gandhi`, whose header is live but whose post
  list is not.
- **The profile feed is a third-party bridge.** `xitter.gq` is unaffiliated with X and could
  change shape or disappear. Parsing is deliberately shallow and every failure path returns
  the fallback profile rather than throwing.
- **No Telegram integration in this repository.** An earlier version of the empty-state copy
  claimed notifications were active; that claim has been removed.
- No cron configuration (`vercel.json`) is committed, and `rss-parser` is a dependency that
  is currently unused — both point at the ingest layer being unfinished or external.
