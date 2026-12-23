import { Redis } from '@upstash/redis';

export const revalidate = 60;

export default async function HomePage() {
  const redis = Redis.fromEnv();
  const rawAlerts = await redis.lrange('recent_reset_alerts', 0, 10);
  const alerts = rawAlerts.map((item) =>
    typeof item === 'string' ? JSON.parse(item) : item
  );

  return (
    <main className="max-w-2xl mx-auto p-6 font-sans">
      <div className="mb-8 border-b pb-4">
        <h1 className="text-2xl font-bold">ChatGPT Reset Tracker</h1>
        <p className="text-sm text-gray-500 mt-1">
          Monitoring @thsottiaux &amp; @sama for global limit and banked resets
        </p>
      </div>

      {alerts.length === 0 ? (
        <div className="p-6 border rounded-lg bg-gray-50 text-center text-gray-600">
          No limit resets logged yet. Telegram notifications are active.
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert: any, idx: number) => (
            <div key={idx} className="p-4 border rounded-lg shadow-sm bg-white">
              <div className="flex justify-between items-center text-xs text-gray-500 mb-2">
                <span className="font-semibold text-black">{alert.handle}</span>
                <span>{new Date(alert.date).toLocaleString()}</span>
              </div>
              <p className="text-gray-800 text-sm whitespace-pre-line">{alert.text}</p>
              <a
                href={alert.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block mt-3 text-xs font-medium text-blue-600 hover:underline"
              >
                Open original post on X →
              </a>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
