/**
 * Asks the live sites who may show their pages inside another page.
 *
 * One address may be framed: the calculator on promptspend.dev. Everything
 * else must refuse, because a page that can be framed can have its buttons
 * put under somebody else's. The headers come from two places, our Worker and
 * a Cloudflare rule outside this repository, so only the live answer proves it.
 *
 *   npx tsx scripts/check-framing.ts
 */
import { frameable } from '../src/lib/embed/frameable';

const FRAMED = 'https://promptspend.dev/embed/calculator/';

const REFUSING = [
  'https://promptspend.com/',
  'https://promptspend.com/alerts/',
  'https://promptspend.com/check-a-bill/',
  'https://promptspend.com/embed/',
  'https://promptspend.com/embed/calculator/',
  'https://promptspend.com/models/',
  'https://promptspend.com/receipt/',
  'https://promptspend.com/token-counter/',
  'https://promptspend.com/claude-token-cost-calculator/',
  'https://promptspend.com/images/',
  'https://promptspend.com/video/',
  'https://promptspend.com/cheapest/',
  'https://promptspend.com/free-tiers/',
  'https://promptspend.com/support/',
  'https://promptspend.com/privacy/',
  'https://promptspend.com/no-such-page/',
  'https://api.promptspend.dev/',
  'https://api.promptspend.dev/v1/email/confirm',
  'https://api.promptspend.dev/v1/email/unsubscribe',
  'https://api.promptspend.dev/v1/launch/confirm',
  'https://promptspend.dev/',
  'https://promptspend.dev/status',
  'https://promptspend.dev/embed/',
  'https://updates.promptspend.dev/',
];

async function main(): Promise<void> {
  const wrong: string[] = [];
  for (const [url, expected] of [
    [FRAMED, true] as const,
    ...REFUSING.map((address) => [address, false] as const),
  ]) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    // Framed means the calculator itself: our own "not available" page can be framed too.
    const shown = expected
      ? response.status === 200 && (await response.text()).includes('id="fields"')
      : true;
    const actual = frameable(response.headers) && shown;
    console.log(
      `${actual === expected ? '✓' : '✗'} ${response.status} ${actual ? 'framed ' : 'refuses'} ${url}`,
    );
    if (actual !== expected) wrong.push(url);
  }
  if (wrong.length > 0) {
    console.error(`\n${wrong.length} address(es) answer the wrong way about being framed.`);
    process.exitCode = 1;
  }
}

await main();
