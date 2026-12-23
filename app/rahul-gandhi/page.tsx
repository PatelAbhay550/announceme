import { Redis } from '@upstash/redis';
import Link from 'next/link';
import type { Metadata } from 'next';
import { parseAlerts, initialFor, type Alert } from '@/lib/alerts';
import { fetchProfile } from '@/lib/xitter';
import { DegradedState, EmptyState } from '@/components/states';
import { Timeline } from '@/components/timeline';

/**
 * `lrange` is not a `fetch()`, so it does not opt the route into dynamic
 * rendering on its own. Without this window the build-time snapshot would be
 * served forever.
 */
export const revalidate = 60;

/**
 * Static fallback metadata. The name, handle and bio are owned by the feed and
 * change without a deploy, so they are rendered in the header rather than
 * duplicated here; these strings only describe the route.
 */
export const metadata: Metadata = {
  title: 'Rahul Gandhi',
  description: 'Posts collected from @RahulGandhi on X.',
  alternates: { canonical: '/rahul-gandhi' },
};

/** Redis list this route reads. Written by the (still missing) ingest layer. */
const LIST_KEY = 'rahul_gandhi_tweets';

/** Inclusive range: 0..49 returns 50 entries, not 51. */
const LIMIT = 50;

export default async function RahulGandhiPage() {
  let posts: Alert[] = [];
  let degraded = false;

  // Profile lookups fail soft (monogram, no bio), so they must not be able to
  // trip the degraded state that is meant to signal a Redis outage. The Redis
  // read is wrapped in its own IIFE for exactly that reason.
  const [profile] = await Promise.all([
    fetchProfile(),
    (async () => {
      try {
        const raw = await Redis.fromEnv().lrange(LIST_KEY, 0, LIMIT - 1);
        posts = parseAlerts(raw as unknown[]);
      } catch {
        degraded = true;
      }
    })(),
  ]);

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
          {profile.name}
        </span>
      </nav>

      <header className="mb-8 border-b border-black/10 pb-5 dark:border-white/10">
        <div className="flex items-start gap-4">
          {profile.avatar ? (
            // Plain <img>: the URL belongs to pbs.twimg.com and the host is not
            // guaranteed, so next/image would throw without a remotePatterns
            // entry. Fixed 64x64 box keeps the monogram fallback identical.
            /* eslint-disable-next-line @next/next/no-img-element -- remote host is not known ahead of time */
            <img
              src={profile.avatar}
              alt=""
              width={64}
              height={64}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15"
            />
          ) : (
            <span
              aria-hidden
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-2xl font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {initialFor(profile.handle)}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {profile.name}
              </h1>
              <a
                href={profile.profileUrl}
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
              {profile.handle}
            </p>
            {profile.bio && (
              <p className="mt-2 text-sm leading-relaxed [overflow-wrap:anywhere] text-zinc-600 dark:text-zinc-300">
                {profile.bio}
              </p>
            )}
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
