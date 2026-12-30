// Every built-in name an engine has, and what the app's own formatting calls
// return. Runs inside the app on both phones, and in Node for comparison.
export const names = () => {
  const out = {};
  const seen = new Set();
  const list = (label, value, depth) => {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null || seen.has(value)) return;
    seen.add(value);
    let keys = [];
    try { keys = Reflect.ownKeys(value); } catch { return; }
    for (const key of keys) {
      const name = `${label}.${typeof key === 'symbol' ? `[${key.toString()}]` : key}`;
      let type = 'accessor', child;
      try {
        const d = Object.getOwnPropertyDescriptor(value, key);
        if (d && 'value' in d) { type = typeof d.value; child = d.value; }
        else if (label === 'globalThis') { child = value[key]; type = typeof child; }
      } catch { type = 'throws'; }
      out[name] = type;
      if (depth > 0 && child) list(name, child, depth - 1);
    }
  };
  const standard = ['Object','Function','Array','String','Number','Boolean','Symbol','BigInt','Math','JSON','Date','RegExp','Promise','Map','Set','WeakMap','WeakSet','WeakRef','FinalizationRegistry','Reflect','Proxy','Error','AggregateError','Intl','Iterator','ArrayBuffer','SharedArrayBuffer','DataView','Uint8Array','Float16Array','Atomics','URL','URLSearchParams','TextEncoder','TextDecoder','AbortController','AbortSignal','Headers','Request','Response','Blob','File','FormData','Event','EventTarget','performance','crypto','ReadableStream','queueMicrotask','structuredClone','atob','btoa','fetch','setTimeout','setImmediate','requestIdleCallback','globalThis','Temporal'];
  for (const name of standard) {
    let value;
    try { value = globalThis[name]; } catch { /* not there */ }
    if (value === undefined) continue;
    out[name] = typeof value;
    if (name !== 'globalThis') list(name, value, name === 'Intl' ? 2 : 1);
  }
  try { list('TypedArray', Object.getPrototypeOf(Uint8Array), 1); } catch { /* none */ }
  try { list('ArrayIterator.prototype', Object.getPrototypeOf([].values()), 0); } catch { /* none */ }
  try { list('Generator.prototype', Object.getPrototypeOf(Object.getPrototypeOf((function* g() {})())), 0); } catch { /* none */ }
  return out;
};

const attempt = (work) => { try { return String(work()); } catch (error) { return `THROWS ${error}`; } };

export const behavior = () => {
  const out = {};
  const day = new Date(2026, 11, 7, 21, 5, 9);
  const put = (name, work) => { out[name] = attempt(work); };
  for (const region of [undefined, 'en-US', 'en-GB', 'en-IN', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR', 'ja-JP', 'ar-EG', 'sv-SE']) {
    const at = (name, work) => put(`${region} ${name}`, work);
    at('locale', () => new Intl.NumberFormat(region).resolvedOptions().locale);
    at('ones', () => `${new Intl.NumberFormat(region).format(1111111)} ${new Intl.NumberFormat(region).format(1.1)}`);
    at('day-month', () => new Intl.DateTimeFormat(region, { day: 'numeric', month: 'short' }).format(day));
    at('dateStyle', () => new Intl.DateTimeFormat(region, { dateStyle: 'medium' }).format(day));
    at('dateStyle timeStyle', () => new Intl.DateTimeFormat(region, { dateStyle: 'medium', timeStyle: 'short' }).format(day));
    at('clock', () => new Intl.DateTimeFormat(region, { hour: 'numeric', minute: '2-digit' }).format(day));
    at('day clock', () => new Intl.DateTimeFormat(region, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(day));
  }
  for (const n of [0, 0.1, 7.5, 999, 1000, 10699.4, 1234567.891, -1234, 1e21, NaN, Infinity]) {
    put(`${n} en-US`, () => n.toLocaleString('en-US'));
    put(`${n} en-US max6`, () => n.toLocaleString('en-US', { maximumFractionDigits: 6 }));
    put(`${n} en-US 2-2`, () => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    put(`${n} toFixed/precision`, () => `${n.toFixed(2)} ${n.toPrecision(3)}`);
  }
  put('sort names', () => ['GPT-5.4', 'gpt-5.4 mini', 'Claude Opus', 'claude-3', 'o3', 'Émile', 'DeepSeek V3', 'deepseek-r1', 'Llama 4', 'Qwen3 235B', 'Qwen3 30B', '1024/high', '512/low', '_x', 'Z', 'a'].sort((a, b) => a.localeCompare(b)).join('|'));
  for (const text of ['2026-12-27T00:00:00Z', '2026-12-27T23:59:59.999Z', '2026-12-27', '2026-12-27T10:00:00', '2026-12-27T10:00:00+02:00', '2026-12-29T03:00:12.123456Z', 'not a date', '', '2026-02-31T00:00:00Z'])
    put(`Date.parse ${text}`, () => Date.parse(text));
  put('replaceAll', () => 'a.b.c'.replaceAll('.', '-'));
  put('trim', () => JSON.stringify('\u00a0\ufeffa\u2003'.trim()));
  put('upper', () => 'straße İi'.toUpperCase() + 'İ'.toLowerCase() + 'i'.toLocaleUpperCase());
  put('normalize', () => ['é', 'é'.normalize('NFD').length, 'ﬁ'.normalize('NFKC')].join());
  put('regex groups', () => [new RegExp('\\p{Lu}+', 'gu').exec('abÉC')?.[0], new RegExp('(?<=a)b').test('ab'), new RegExp('(?<y>\\d+)').exec('x12').groups.y].join());
  put('sort stable', () => [3, 1, 2].toSorted?.().join());
  put('btoa', () => btoa('hi') + atob('aGk='));
  put('url', () => { const u = new URL('https://promptspend.com/?m=a,b&x=1%202+3#h'); return [u.origin, u.pathname, u.search, u.hash, u.searchParams.get('x'), u.searchParams.toString()].join(' '); });
  put('params', () => { const p = new URLSearchParams({ a: '1,2', b: 'x y&z' }); p.set('c', 'é'); p.delete('a'); return `${p.toString()} ${p.has('b')} ${[...p.keys()].join()}`; });
  put('text bytes', () => new TextEncoder().encode('é€😀').join() + new TextDecoder().decode(new Uint8Array([226, 130, 172])));
  put('clone', () => JSON.stringify(structuredClone({ a: [1, { b: 2 }] })));
  put('time zone', () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  return out;
};
