import { Redis } from '@upstash/redis';
import Link from 'next/link';
import type { Metadata } from 'next';
import { parseAlerts, type Alert } from '@/lib/alerts';
import { DegradedState, EmptyState } from '@/components/states';
import { Timeline } from '@/components/timeline';

/**
 * Same rationale as the home feed: `lrange` is not a `fetch()`, so without
 * this the route would be a static snapshot frozen at build time.
 */
export const revalidate = 60;

/**
 * X has no public read API, so the profile is not fetched at runtime — these
 * strings are hand-maintained. Edit them here when they go stale. The bio is
 * deliberately limited to what the page itself does, rather than restating
 * claims about the account that this repository cannot verify.
 */
const PROFILE = {
  name: 'Rahul Gandhi',
  handle: '@RahulGandhi',
  bio: 'Posts collected from @RahulGandhi on X.',
  profileUrl: 'https://x.com/RahulGandhi',
} as const;

/** Redis list this route reads. Written by the (still missing) ingest layer. */
const LIST_KEY = 'rahul_gandhi_tweets';

/** Inclusive range: 0..49 returns 50 entries, not 51. */
const LIMIT = 50;

export const metadata: Metadata = {
  title: PROFILE.name,
  description: PROFILE.bio,
  alternates: { canonical: '/rahul-gandhi' },
};

export default async function RahulGandhiPage() {
  let posts: Alert[] = [];
  let degraded = false;

  try {
    const raw = await Redis.fromEnv().lrange(LIST_KEY, 0, LIMIT - 1);
    posts = parseAlerts(raw as unknown[]);
  } catch {
    degraded = true;
  }

  const initial = PROFILE.name.charAt(0).toUpperCase();

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 font-sans">
      <nav className="mb-6 flex gap-2 text-xs font-medium">
        <Link
          href="/"
          className="rounded-full px-3 py-1 text-zinc-600 ring-1 ring-black/10 transition hover:bg-zinc-50 dark:text-zinc-300 dark:ring-white/15 dark:hover:bg-zinc-900"
        >
          Resets
        </Link>
        <span className="rounded-full bg-zinc-900 px-3 py-1 text-white dark:bg-zinc-100 dark:text-zinc-900">
          {PROFILE.name}
        </span>
      </nav>

      <header className="mb-8 border-b border-black/10 pb-5 dark:border-white/10">
        <div className="flex items-start gap-4">
          {/* Monogram, not a fetched avatar: no image URL is hardcoded here,
              so nothing can break or hotlink a third party. */}
          <span
            aria-hidden
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-2xl font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {initial}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {PROFILE.name}
              </h1>
              <a
                href={PROFILE.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 transition hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                View on X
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
            </div>

            <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
              {PROFILE.handle}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              {PROFILE.bio}
            </p>
          </div>
        </div>

        {posts.length > 0 && (
          <p className="mt-4 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {posts.length} {posts.length === 1 ? 'post' : 'posts'} collected
          </p>
        )}
      </header>

      {degraded ? (
        <DegradedState />
      ) : posts.length === 0 ? (
        <EmptyState
          title="No posts collected yet"
          hint="This profile fills in once posts have been gathered for it."
        />
      ) : (
        <Timeline alerts={posts} />
      )}
    </main>
  );
}
