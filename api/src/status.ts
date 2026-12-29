/**
 * `/status`: is each PromptSpend service working right now, for anyone to read.
 *
 * It asks the same questions as the scheduled check in
 * `.github/workflows/service-health.yml`, at the moment somebody looks. Only
 * working / not working is repeated here; the services' own health answers
 * carry detail that is for whoever is fixing them.
 *
 * No visit tags and no script: people open this when something is broken.
 */
import type { SyncStatus } from '../../packages/core/src/pricing/health';
import type { Env } from './env';

/** How long one answer is reused, so a page people refresh cannot become a load test. */
const STATUS_CACHE_SECONDS = 60;
const STATUS_CACHE_KEY = 'https://catalog.promptspend.dev/__cache/status/v1/';
const TIMEOUT_MS = 5000;

export interface ServiceStatus {
  name: string;
  what: string;
  ok: boolean;
  note: string;
}

/** True when `url` answers 200 with `expected` in it. Remembered for a minute. */
async function answers(key: string, url: string, expected: RegExp, ctx: ExecutionContext): Promise<boolean> {
  const cacheKey = new Request(`${STATUS_CACHE_KEY}${key}`);
  const cached = await caches.default.match(cacheKey);
  if (cached) return (await cached.text()) === 'ok';
  let ok = false;
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    ok = response.status === 200 && expected.test(await response.text());
  } catch {
    ok = false;
  }
  ctx.waitUntil(
    caches.default.put(
      cacheKey,
      new Response(ok ? 'ok' : 'down', {
        headers: { 'Cache-Control': `public, max-age=${STATUS_CACHE_SECONDS}` },
      }),
    ),
  );
  return ok;
}

export interface CatalogState {
  readable: boolean;
  stale: boolean;
  generatedAt: string | null;
  sync: SyncStatus | null;
}

export async function serviceStatuses(
  state: CatalogState,
  env: Env,
  ctx: ExecutionContext,
): Promise<ServiceStatus[]> {
  const [alerts, updates] = await Promise.all([
    answers('alerts', env.ALERTS_HEALTH_URL, /"ok":\s*true/, ctx),
    answers('updates', env.UPDATES_URL, /PromptSpend app update server/, ctx),
  ]);
  const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace('T', ' ') + ' UTC' : null);
  const synced = day(state.sync?.succeededAt);
  return [
    {
      name: 'Pricing API',
      what: 'promptspend.dev/v1 and the hosted MCP server',
      ok: state.readable,
      note: state.readable
        ? 'Answering with a valid catalog.'
        : 'The price catalog cannot be read right now.',
    },
    {
      name: 'Daily price check',
      what: 'The morning run that re-checks every price',
      ok: state.readable && !state.stale,
      note: synced ? `Last completed ${synced}.` : 'No completed run is on record right now.',
    },
    {
      name: 'Price alerts',
      what: 'Email and browser alerts',
      ok: alerts,
      note: alerts ? 'Healthy.' : 'Not answering as healthy.',
    },
    {
      name: 'App updates',
      what: 'The update server for the iPhone and Android apps',
      ok: updates,
      note: updates ? 'Answering.' : 'Not answering.',
    },
  ];
}

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function statusPage(origin: string, siteOrigin: string, services: ServiceStatus[], now: Date): string {
  const down = services.filter((service) => !service.ok).length;
  const headline =
    down === 0
      ? 'Everything is working'
      : `${down} of ${services.length} services ${down === 1 ? 'has' : 'have'} a problem`;
  const rows = services
    .map(
      (service) =>
        `            <tr><td><strong>${escape(service.name)}</strong><br /><span class="muted">${escape(service.what)}</span></td>` +
        `<td class="${service.ok ? 'up' : 'down'}">${service.ok ? '✓ Working' : '✕ Problem'}</td>` +
        `<td class="muted">${escape(service.note)}</td></tr>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PromptSpend status: ${headline}</title>
    <meta name="description" content="Whether the PromptSpend pricing API, daily price check, price alerts and app updates are working right now." />
    <meta name="color-scheme" content="light dark" />
    <link rel="canonical" href="${origin}/status" />
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <div class="wrap">
      <main>
        <h1>${headline}</h1>
        <p class="lede">Checked ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC. Reload the page to check again.</p>
        <div class="card tablewrap">
          <table>
            <thead><tr><th>Service</th><th>Now</th><th>Detail</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        <p class="muted">
          For a program, <a href="/v1/health">/v1/health</a> answers 200 while prices are fresh and 503 when they
          are not. The same checks run on a schedule several times a day and open a public issue on
          <a href="https://github.com/AndrewAvery7/promptspend/issues">GitHub</a> when one fails.
        </p>
      </main>
      <footer>
        <p><a href="/">Pricing API</a> &middot; <a href="${siteOrigin}/">Calculator</a> &middot;
          <a href="${siteOrigin}/support/">Support</a></p>
      </footer>
    </div>
  </body>
</html>
`;
}
