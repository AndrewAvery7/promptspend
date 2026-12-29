/**
 * Asking the live update server what a phone would be told, and checking the
 * answer the way the app does. Shared by publish-update.mjs and the scheduled
 * check (check-live-updates.mjs), and built only on Node, so it runs without an
 * install.
 */
import { createHash, verify } from 'node:crypto';

export const UPDATE_ORIGIN = 'https://updates.promptspend.dev';
export const SIGNING_KEY_ID = 'main';

/**
 * What the signed text says it is for. The app picks code by version, but
 * nothing in the protocol names the platform, so an iPhone release copied to the
 * Android address would still carry a good signature. Signing the platform and
 * version closes that: whoever serves the file cannot change either.
 * @param {string} platform
 * @param {string} runtimeVersion
 */
export function madeFor(platform, runtimeVersion) {
  return { manifest: { platform }, directive: { platform, runtimeVersion } };
}

/**
 * Why a signed release must not be offered to this platform and version, or
 * null. Releases signed before 2026-12-29 name no platform; those are accepted.
 * @param {'manifest' | 'directive'} kind
 * @param {any} signed the parsed manifest or directive
 * @param {string} platform
 * @param {string} runtimeVersion
 * @returns {string | null}
 */
export function wrongTarget(kind, signed, platform, runtimeVersion) {
  const named = kind === 'manifest' ? signed.metadata?.platform : signed.extra?.platform;
  const version = kind === 'manifest' ? signed.runtimeVersion : signed.extra?.runtimeVersion;
  if (named !== undefined && named !== platform) return `it was signed for ${named}`;
  if (version !== undefined && version !== runtimeVersion) return `it was signed for version ${version}`;
  if (kind === 'manifest' && version === undefined) return 'it names no version';
  return null;
}

/**
 * Ask as a phone asks, then check the signature against the app's certificate,
 * the platform and version, and every file against the hash the manifest gives.
 * @param {{platform: string, runtimeVersion: string, certificate: import('node:crypto').KeyObject, fetch?: typeof fetch, origin?: string}} options
 * @returns {Promise<{ok: boolean, kind: 'none' | 'manifest' | 'directive' | 'error', id?: string, message: string}>}
 */
export async function checkLiveUpdate({
  platform,
  runtimeVersion,
  certificate,
  fetch: get = fetch,
  origin = UPDATE_ORIGIN,
}) {
  const where = `${platform} ${runtimeVersion}`;
  const bad = (message) => ({
    ok: false,
    kind: /** @type {const} */ ('error'),
    message: `${where}: ${message}`,
  });
  const response = await get(`${origin}/manifest`, {
    headers: {
      'expo-protocol-version': '1',
      'expo-platform': platform,
      'expo-runtime-version': runtimeVersion,
      accept: 'application/expo+json;q=0.9, application/json;q=0.8, multipart/mixed',
      'expo-expect-signature': `sig, keyid="${SIGNING_KEY_ID}", alg="rsa-v1_5-sha256"`,
      // The first group is in every gradual rollout, so this sees the newest.
      'expo-extra-params': 'rollout-group="0"',
    },
  });
  if (response.status === 204) {
    return {
      ok: true,
      kind: 'none',
      message: `${where}: nothing published (phones run the code they shipped with)`,
    };
  }
  const boundary = /boundary=([^;]+)/.exec(response.headers.get('content-type') ?? '')?.[1];
  if (response.status !== 200 || !boundary) {
    return bad(`unexpected reply ${response.status} ${response.headers.get('content-type')}`);
  }
  const raw = Buffer.from(await response.arrayBuffer()).toString('utf8');
  for (const chunk of raw.split(`--${boundary}`).slice(1, -1)) {
    const [head, ...rest] = chunk.replace(/^\r\n/, '').split('\r\n\r\n');
    const body = rest.join('\r\n\r\n').replace(/\r\n$/, '');
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (name !== 'manifest' && name !== 'directive') continue;
    const signature = /expo-signature:.*sig="([^"]+)"/i.exec(head)?.[1] ?? '';
    if (!verify('sha256', Buffer.from(body), certificate, Buffer.from(signature, 'base64'))) {
      return bad(`the ${name} signature does not verify against certs/certificate.pem`);
    }
    const signed = JSON.parse(body);
    const wrong = wrongTarget(name, signed, platform, runtimeVersion);
    if (wrong) return bad(`the ${name} does not belong here: ${wrong}`);
    if (name === 'directive') {
      return {
        ok: true,
        kind: 'directive',
        message: `${where}: rollback directive live and signed (${signed.type})`,
      };
    }
    for (const asset of [signed.launchAsset, ...signed.assets]) {
      const file = await get(asset.url);
      const bytes = Buffer.from(await file.arrayBuffer());
      if (file.status !== 200 || createHash('sha256').update(bytes).digest('base64url') !== asset.hash) {
        return bad(`asset ${asset.key} is missing or does not match its hash`);
      }
    }
    return {
      ok: true,
      kind: 'manifest',
      id: signed.id,
      message: `${where}: live update ${signed.id} verified (signature + ${1 + signed.assets.length} files)`,
    };
  }
  return bad('reply had no manifest or directive part');
}
