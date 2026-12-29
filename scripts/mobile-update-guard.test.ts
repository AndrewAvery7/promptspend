import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// @ts-expect-error plain JavaScript, shared with the command-line scripts
import * as guard from '../apps/mobile/scripts/lib/release-guard.mjs';
// @ts-expect-error plain JavaScript, shared with the command-line scripts
import { checkLiveUpdate, madeFor } from '../apps/mobile/scripts/lib/live-update.mjs';
// @ts-expect-error plain JavaScript, shared with the command-line scripts
import * as release from '../apps/mobile/scripts/lib/update-release.mjs';

const { commitWithPassedChecks, fitProblems, nativeDifferences, publishProblems, storeBuildFor } = guard;
const { changeRollout, parsePercent, previousUpdate, reissue, withRollout } = release;
const read = (path: string) => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8');
const app = JSON.parse(read('apps/mobile/app.json'));
const records = JSON.parse(read('apps/mobile/store/native-builds.json'));

const build = {
  commit: 'da4de9df1387b998cdbc0acf1d059cd4dc192a80',
  fingerprint: 'aaa',
  sources: {
    expoConfig: '1',
    'expoAutolinkingConfig:ios': '1',
    'node_modules/expo-updates/package.json': '1',
    'node_modules/@react-native-firebase/app/package.json': '1',
  },
};

describe('does this code fit the store build', () => {
  it('accepts an identical fingerprint', () => {
    expect(
      fitProblems({ version: '0.2.6', platform: 'ios', build, current: { hash: 'aaa', sources: {} } }),
    ).toEqual([]);
  });

  it('names each native package that moved, as the December 28 patch drift did', () => {
    const current = {
      hash: 'bbb',
      sources: {
        ...build.sources,
        'expoAutolinkingConfig:ios': '2',
        'node_modules/expo-updates/package.json': '2',
        'node_modules/expo-camera/package.json': '1',
      },
    };
    const [problem] = fitProblems({ version: '0.2.6', platform: 'ios', build, current });
    expect(problem).toContain('native package expo-updates changed');
    expect(problem).toContain('native package expo-camera added');
    expect(problem).toContain('made from da4de9d');
  });

  it('refuses a version no store build is recorded for', () => {
    expect(storeBuildFor(records, '9.9.9', 'ios')).toBeNull();
    expect(
      fitProblems({ version: '9.9.9', platform: 'ios', build: null, current: { hash: 'a', sources: {} } })[0],
    ).toMatch(/no ios store build of 9\.9\.9 is recorded/);
  });

  it('reports a changed package list even when no package is named', () => {
    expect(
      nativeDifferences({ 'expoAutolinkingConfig:ios': '1' }, { 'expoAutolinkingConfig:ios': '2' }),
    ).toEqual(['the list of linked native packages']);
  });

  it('keeps the record of the 0.2.6 store builds that are on phones', () => {
    expect(storeBuildFor(records, '0.2.6', 'ios')?.buildNumber).toBe(35);
    expect(storeBuildFor(records, '0.2.6', 'android')?.buildNumber).toBe(30);
    expect(app.expo.runtimeVersion.policy).toBe('appVersion');
  });
});

describe('may this commit be published', () => {
  const ready = { dirty: false, onMain: true, checkedCommit: 'abc', commit: 'abcdef123', fit: [] };

  it('passes a clean, merged, checked commit', () => {
    expect(publishProblems(ready)).toEqual([]);
  });

  it.each([
    [{ dirty: true }, /uncommitted/],
    [{ onMain: false }, /not on main/],
    [{ checkedCommit: null }, /no passed CI run/],
    [{ fit: ['does not fit'] }, /does not fit/],
  ])('refuses %j', (change, message) => {
    const problems = publishProblems({ ...ready, ...change });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(message);
  });

  it('accepts an earlier passed run when the app code has not changed since', () => {
    expect(commitWithPassedChecks(['new', 'old'], (sha: string) => sha === 'old')).toBe('old');
    expect(commitWithPassedChecks(['new'], () => false)).toBeNull();
  });
});

describe('gradual rollout', () => {
  const live = { kind: 'update' as const, manifest: 'A', signature: 'a' };
  const next = { kind: 'update' as const, manifest: 'B', signature: 'b' };

  it('keeps what is live for the phones outside the share', () => {
    expect(withRollout(next, live, 10)).toEqual({ ...next, rollout: { percent: 10, fallback: live } });
    expect(withRollout(next, null, 10).rollout?.fallback).toBeNull();
  });

  it('refuses a second rollout on top of a running one', () => {
    expect(() => withRollout(next, withRollout(next, live, 10), 10)).toThrow(/still rolling out/);
  });

  it('widens, then finishes as a plain update', () => {
    const running = withRollout(next, live, 10);
    expect(changeRollout(running, 50).rollout?.percent).toBe(50);
    expect(changeRollout(running, 100)).toEqual(next);
    expect(() => changeRollout(live, 50)).toThrow(/nothing is rolling out/);
  });

  it('takes only shares the phone groups can express', () => {
    expect(parsePercent('10')).toBe(10);
    for (const bad of ['0', '3', '101', 'ten', undefined as unknown as string]) {
      expect(() => parsePercent(bad)).toThrow(/multiple of 5/);
    }
  });
});

describe('back to the previous update', () => {
  const entry = (stamp: string, bundle: string | null, restores?: string) => ({
    stamp,
    kind: bundle ? ('update' as const) : ('rollback' as const),
    ...(bundle ? { bundle } : {}),
    commit: `commit-${stamp}`,
    message: stamp,
    publishedAt: stamp,
    ...(restores ? { restores } : {}),
  });

  it('returns the one before the newest', () => {
    expect(previousUpdate([entry('1', 'A'), entry('2', 'B')])?.stamp).toBe('1');
  });

  it('skips a repeat of the same files', () => {
    expect(previousUpdate([entry('1', 'A'), entry('2', 'B'), entry('3', 'B')])?.stamp).toBe('1');
  });

  it('still goes back one step after a return to the store build', () => {
    expect(previousUpdate([entry('1', 'A'), entry('2', 'B'), entry('3', null)])?.stamp).toBe('1');
  });

  it('goes further back when asked twice, never forward to the bad one', () => {
    const entries = [entry('1', 'A'), entry('2', 'B'), entry('3', 'C'), entry('4', 'B', '2')];
    expect(previousUpdate(entries)?.stamp).toBe('1');
  });

  it('is null when there is nothing earlier', () => {
    expect(previousUpdate([])).toBeNull();
    expect(previousUpdate([entry('1', 'A')])).toBeNull();
  });

  it('sends the same files under a new id and time, or phones would ignore them', () => {
    const manifest = JSON.stringify({ id: 'old', createdAt: 'then', launchAsset: { hash: 'A' } });
    expect(JSON.parse(reissue(manifest, 'new', 'now', 'ios'))).toEqual({
      id: 'new',
      createdAt: 'now',
      launchAsset: { hash: 'A' },
      metadata: { platform: 'ios' },
    });
  });
});

it('uses the same number of rollout groups in the app, the server and the publish script', () => {
  const inApp = /ROLLOUT_GROUPS = (\d+)/.exec(read('apps/mobile/src/lib/appUpdates.ts'))?.[1];
  const onServer = /ROLLOUT_GROUPS = (\d+)/.exec(read('updates/src/index.ts'))?.[1];
  expect([inApp, onServer]).toEqual([String(release.ROLLOUT_GROUPS), String(release.ROLLOUT_GROUPS)]);
});

describe('checking what the live server offers', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const file = Buffer.from('the app code');
  const hash = createHash('sha256').update(file).digest('base64url');
  const manifestFor = (platform: string, runtimeVersion: string) =>
    JSON.stringify({
      id: 'one',
      runtimeVersion,
      launchAsset: { key: 'bundle', hash, url: `https://updates.test/assets/${hash}` },
      assets: [],
      metadata: madeFor(platform, runtimeVersion).manifest,
    });
  const signed = (body: string, key = keys.privateKey) =>
    sign('sha256', Buffer.from(body), key).toString('base64');

  /** A server that answers every manifest request with this signed part. */
  const check = (
    name: 'manifest' | 'directive',
    body: string,
    { signature = signed(body), served = file }: { signature?: string; served?: Buffer } = {},
  ) =>
    checkLiveUpdate({
      platform: 'ios',
      runtimeVersion: '1.0.0',
      certificate: keys.publicKey,
      fetch: async (url: string) =>
        url.includes('/assets/')
          ? new Response(new Uint8Array(served))
          : new Response(
              `--b\r\ncontent-disposition: form-data; name="${name}"\r\nexpo-signature: sig="${signature}", keyid="main"\r\n\r\n${body}\r\n--b--\r\n`,
              { headers: { 'content-type': 'multipart/mixed; boundary=b' } },
            ),
    });

  it('accepts an update signed for this platform and version', async () => {
    expect(await check('manifest', manifestFor('ios', '1.0.0'))).toMatchObject({ ok: true, id: 'one' });
  });

  it('refuses a well-signed update made for the other platform or another version', async () => {
    expect((await check('manifest', manifestFor('android', '1.0.0'))).message).toContain(
      'signed for android',
    );
    expect((await check('manifest', manifestFor('ios', '0.9.0'))).message).toContain('version 0.9.0');
    const directive = JSON.stringify({
      type: 'rollBackToEmbedded',
      extra: madeFor('android', '1.0.0').directive,
    });
    expect((await check('directive', directive)).ok).toBe(false);
  });

  it('refuses a changed manifest, another key and a changed file', async () => {
    const body = manifestFor('ios', '1.0.0');
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect((await check('manifest', body.replace('one', 'two'), { signature: signed(body) })).ok).toBe(false);
    expect((await check('manifest', body, { signature: signed(body, other) })).ok).toBe(false);
    expect((await check('manifest', body, { served: Buffer.from('other code') })).ok).toBe(false);
  });
});
