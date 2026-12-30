// Added to the update for the last step only. Asks the phone's own engine what
// it has, counts tokens, then opens every screen and records what went wrong.
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { countExactly } from './exactTokens';
import * as format from './format';

import { behavior, names } from './otaInventory.js';
const errors: string[] = [];
const realError = console.error;
console.error = (...parts: unknown[]) => {
  errors.push(parts.map((part) => (part instanceof Error ? `${part}` : String((part as { message?: string })?.message ?? part))).join(' ').slice(0, 400));
  realError(...parts);
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (part: string, body: unknown) =>
  fetch(`http://127.0.0.1:8787/probe-${Platform.OS}-${part}`, { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
const TEXTS = ['Hello world', 'You are a support agent. Answer in two short sentences.', "It's 3.14 — naïve café, 東京タワー 🎉🎉", '  if (x) {\n\treturn y;\n  }\n\n\n', 'مرحبا بالعالم 123456', 'ACGT'.repeat(50)];

async function run() {
  await wait(4000);
  await send('names', names());
  await send('behavior', {
    ...behavior(),
    money: [0, 0.00042, 0.089, 7.5, 357, 10699.4, -1234].map(format.formatMoney).join(' '),
    count: format.formatCount(1234567),
    number: format.formatNumber(0.1),
    percent: format.formatPercent(0.125, 1),
    context: format.formatContext(1048576),
    day: format.formatDay('2026-12-07'),
    clock: format.formatClock(new Date(2026, 11, 7, 21, 5), true),
  });
  try {
    const counts = [];
    for (const text of TEXTS) counts.push(await countExactly(text));
    await send('tokens', { counts });
  } catch (error) {
    await send('tokens', { error: String(error) });
  }
  for (const route of ['/home', '/estimate', '/compare', '/data', '/learn', '/images', '/video', '/receipt', '/home']) {
    errors.length = 0;
    router.navigate(route as never);
    await wait(5000);
    await send(`screen${route.replace('/', '-')}`, { errors: [...errors] });
    await wait(1500);
  }
  await send('finished', {});
}
void run();
