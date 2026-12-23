import { NextResponse } from 'next/server';
import Parser from 'rss-parser';
import { Redis } from '@upstash/redis';

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; ChatGPTResetTracker/1.0)',
  },
});
const redis = Redis.fromEnv();

const FEEDS = [
  { handle: '@thsottiaux', url: 'https://xitter.gq/thsottiaux/rss' },
  { handle: '@sama', url: 'https://xitter.gq/sama/rss' },
];

const RESET_PATTERNS = [
  /\breset(s|ting)?\b/i,
  /\bback to 100%/i,
  /\bbanked\b/i,
  /\bquota(s)?\b/i,
  /\busage limit(s)?\b/i,
  /\blimit(s)? refreshed\b/i,
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendTelegramAlert(text: string) {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: process.env.TELEGRAM_CHAT_ID,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Telegram API error: ${errText}`);
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const newAlerts: any[] = [];

  for (const source of FEEDS) {
    try {
      const feed = await parser.parseURL(source.url);

      for (const item of feed.items.slice(0, 15)) {
        const title = item.title || '';
        const snippet = item.contentSnippet || '';

        if (title.startsWith('R to @') && !title.startsWith(`R to ${source.handle}`)) {
          continue;
        }

        const fullText = `${title}\n${snippet}`;
        const isReset = RESET_PATTERNS.some((regex) => regex.test(fullText));
        if (!isReset || !item.guid) continue;

        const alreadySeen = await redis.sismember('seen_reset_tweets', item.guid);
        if (alreadySeen) continue;

        const xLink = item.link
          ? item.link.replace('https://xitter.gq', 'https://x.com')
          : `https://x.com/${source.handle.replace('@', '')}/status/${item.guid}`;

        const cleanText = snippet.split('—')[0].trim() || title;

        const alertEntry = {
          id: item.guid,
          handle: source.handle,
          text: cleanText,
          date: item.pubDate,
          link: xLink,
        };

        await sendTelegramAlert(
          `🚨 <b>ChatGPT Limit Reset Detected</b> (${source.handle})\n\n${escapeHtml(cleanText)}\n\n<a href="${xLink}">Open on X</a>`
        );

        await redis.sadd('seen_reset_tweets', item.guid);
        await redis.lpush('recent_reset_alerts', JSON.stringify(alertEntry));
        await redis.ltrim('recent_reset_alerts', 0, 19);

        newAlerts.push(alertEntry);
      }
    } catch (err) {
      console.error(`Failed to process ${source.handle}:`, err);
    }
  }

  return NextResponse.json({
    checked: true,
    newAlertsCount: newAlerts.length,
    newAlerts,
  });
}
