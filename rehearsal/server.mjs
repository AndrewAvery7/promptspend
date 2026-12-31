// The real update server's code (updates/src/index.ts) over a folder instead of R2.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { default: worker } = await import(pathToFileURL(path.resolve(process.env.WORKER)).href);
const UPDATES = {
  async get(key) {
    const file = path.join(process.env.FAKE_R2, key);
    if (!existsSync(file)) return null;
    const bytes = readFileSync(file);
    return {
      body: bytes,
      httpEtag: '"x"',
      httpMetadata: { contentType: readFileSync(`${file}.type`, 'utf8') },
      json: async () => JSON.parse(bytes.toString('utf8')),
    };
  },
};
createServer(async (request, response) => {
  if (request.url.startsWith('/probe-')) {
    const parts = [];
    for await (const part of request) parts.push(part);
    writeFileSync(path.join(path.dirname(process.env.LOG), `${request.url.slice(1)}${process.env.TAG_FILE && existsSync(process.env.TAG_FILE) ? readFileSync(process.env.TAG_FILE, 'utf8').trim() : ''}.json`), Buffer.concat(parts));
    response.end('ok');
    return;
  }
  // Stands in for the alert service, for an update bundled with this address.
  // One question is answered; every other is refused and written down.
  if (request.url.startsWith('/v1/')) {
    const known = request.method === 'GET' && request.url === '/v1/config';
    appendFileSync(process.env.LOG, `${JSON.stringify({ at: new Date().toISOString(), alerts: `${request.method} ${request.url}`, status: known ? 200 : 404 })}\n`);
    response.writeHead(known ? 200 : 404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(known ? { emailEnabled: true, turnstileRequired: false, turnstileSiteKey: null } : { error: 'not here' }));
    return;
  }
  // Stands in for a phone of another group: the number this phone drew is
  // swapped on the way to the Worker. A phone that sends none still sends none.
  const drew = request.headers['expo-extra-params'];
  const group = process.env.GROUP_FILE && existsSync(process.env.GROUP_FILE) ? readFileSync(process.env.GROUP_FILE, 'utf8').trim() : '';
  // The publish script asks as group 0, without a running update; leave it alone.
  const asked = group && drew && request.headers['expo-current-update-id'] ? drew.replace(/rollout-group="\d+"/, `rollout-group="${group}"`) : drew;
  const headers = { ...request.headers, ...(asked ? { 'expo-extra-params': asked } : {}) };
  const reply = await worker.fetch(
    new Request(`http://127.0.0.1:8787${request.url}`, { method: request.method, headers }),
    { UPDATES },
  );
  const body = Buffer.from(await reply.arrayBuffer());
  response.writeHead(reply.status, Object.fromEntries(reply.headers));
  response.end(body);
  const h = request.headers;
  const said = body.includes('rollBackToEmbedded') ? 'rollback' : /"id":"([^"]+)"/.exec(body.subarray(0, 2000))?.[1];
  appendFileSync(
    process.env.LOG,
    `${JSON.stringify({ at: new Date().toISOString(), url: request.url.slice(0, 24), status: reply.status, said: request.url === '/manifest' ? said : undefined, running: h['expo-current-update-id'], embedded: h['expo-embedded-update-id'], extra: asked === h['expo-extra-params'] ? asked : `${asked} (drew ${h['expo-extra-params']})`, failed: h['expo-recent-failed-update-ids'], bytes: body.length })}\n`,
  );
}).listen(8787, '127.0.0.1');
