import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLARITY_POLICY_ORIGINS,
  CLARITY_PROJECT_ID,
  CLARITY_TAG_URL,
  shouldLoadClarity,
  startClarity,
  type ClarityDecision,
  type ClarityWindow,
} from './clarity';
import { PRIVATE_BOX, PRIVATE_BOX_HTML } from './private-box';

const fresh = (): Document => document.implementation.createHTMLDocument('t');

const allowed: ClarityDecision = {
  hostname: 'promptspend.com',
  href: 'https://promptspend.com/?s=abc',
  referrer: 'https://www.google.com/',
};

describe('startClarity', () => {
  it('queues the consent signal, then adds the tag for the PromptSpend project', () => {
    const doc = fresh();
    const win: ClarityWindow = {};
    expect(startClarity(doc, win, allowed)).toBe(true);
    const script = doc.head.querySelector('script');
    expect(script?.getAttribute('src')).toBe(`https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`);
    expect(script?.async).toBe(true);
    expect(win.clarity?.q).toEqual([['consentv2', { ad_Storage: 'granted', analytics_Storage: 'granted' }]]);
  });

  it('adds it only once', () => {
    const doc = fresh();
    const win: ClarityWindow = {};
    startClarity(doc, win, allowed);
    expect(startClarity(doc, win, allowed)).toBe(false);
    expect(doc.head.querySelectorAll(`script[src="${CLARITY_TAG_URL}"]`)).toHaveLength(1);
  });

  it('adds nothing, and defines nothing, when not allowed', () => {
    const doc = fresh();
    const win: ClarityWindow = {};
    expect(startClarity(doc, win, { ...allowed, hostname: 'localhost' })).toBe(false);
    expect(doc.head.querySelector('script')).toBeNull();
    expect(win.clarity).toBeUndefined();
  });
});

describe('shouldLoadClarity', () => {
  it('loads on promptspend.com and www only', () => {
    expect(shouldLoadClarity(allowed)).toBe(true);
    expect(shouldLoadClarity({ ...allowed, hostname: 'www.promptspend.com' })).toBe(true);
    for (const hostname of ['localhost', 'andrewavery7.github.io', 'promptspend.dev']) {
      expect(shouldLoadClarity({ ...allowed, hostname })).toBe(false);
    }
  });

  it('never loads where the address or referrer carries an alert key', () => {
    expect(shouldLoadClarity({ ...allowed, href: 'https://promptspend.com/#alerts=SECRET' })).toBe(false);
    expect(shouldLoadClarity({ ...allowed, href: 'https://promptspend.com/privacy/?alerts=SECRET' })).toBe(
      false,
    );
    expect(shouldLoadClarity({ ...allowed, referrer: 'https://promptspend.com/?alerts=SECRET' })).toBe(false);
    expect(shouldLoadClarity({ ...allowed, referrer: 'not a url' })).toBe(false);
    expect(shouldLoadClarity({ ...allowed, referrer: '' })).toBe(true);
  });

  // Owner decision 2026-11-29: no off switch, and Global Privacy Control is not honored.
  it('reads neither a stored analytics choice nor Global Privacy Control', () => {
    const source = readFileSync(resolve(__dirname, 'clarity.ts'), 'utf8');
    expect(source).not.toMatch(/ANALYTICS_CHOICE_KEY|localStorage|navigator\./);
  });

  it('admits exactly the hosts in Microsoft’s CSP guide', () => {
    expect(CLARITY_POLICY_ORIGINS).toEqual(['https://*.clarity.ms', 'https://c.bing.com']);
  });
});

/** Every non-test source file under a directory. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

describe('pasted text never reaches a Clarity recording', () => {
  const src = resolve(__dirname, '../..');
  const textareas = sourceFiles(src).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/<textarea\b[^>]*?(?:\/>|>)/gs)].map((m) => ({
      file: file
        .slice(src.length + 1)
        .split('\\')
        .join('/'),
      tag: m[0],
    })),
  );

  it('finds the six boxes that can hold pasted text', () => {
    expect(textareas.map((t) => t.file).sort()).toEqual([
      'chrome/bill-frame.ts',
      'components/EstimateView.tsx',
      'components/LearnView.tsx',
      // The token counter's box and the Claude calculator's.
      'lib/seo/render.ts',
      'lib/seo/render.ts',
      'receipt/ShareReceiptBuilder.tsx',
    ]);
  });

  it('marks every one of them for Clarity to mask', () => {
    for (const { file, tag } of textareas) expect(tag, file).toMatch(/data-clarity-mask="true"/);
  });

  it('says beside every one of them that the text is not sent', () => {
    for (const { file, tag } of textareas.filter((t) => t.file !== 'chrome/bill-frame.ts')) {
      const source = read(file);
      const after = source.slice(source.indexOf(tag) + tag.length);
      expect(after.slice(0, 500), file).toMatch(/<BoxNote \/>|\$\{boxNote\(ctx\)\}/);
    }
  });

  // The Receipt's preview card and edit fields repeat what was pasted, so the
  // whole builder is masked, not only its textarea.
  it('masks the whole Receipt builder, preview card included', () => {
    expect(read('receipt/ShareReceiptBuilder.tsx')).toContain(
      '<div className="share-builder__grid" data-clarity-mask="true">',
    );
  });
});

/**
 * Masking keeps the text out of the recording, not the code Clarity makes from
 * it (`private-box.ts`). So every box that takes text carries the attribute.
 */
describe('Clarity is kept from every box that takes text', () => {
  const root = resolve(__dirname, '../../..');
  const NOT_TEXT = /\btype=["'](radio|checkbox|range|file|hidden|submit|button|color|image|reset)["']/;
  // The bill checker's boxes sit in a frame Clarity cannot open: `src/chrome/bill-check.ts`.
  const SEALED = /chrome[\\/]bill-frame\.ts$/;

  it('is a word Clarity treats as confidential, on an attribute it does not read', () => {
    expect(PRIVATE_BOX_HTML).toBe('data-no-clarity="secret"');
    expect(Object.entries(PRIVATE_BOX)).toEqual([['data-no-clarity', 'secret']]);
  });

  it('is on every one, in the app, the generated pages and boxes a script makes', () => {
    let found = 0;
    for (const file of [...sourceFiles(resolve(root, 'src')), ...sourceFiles(resolve(root, 'scripts'))]) {
      if (SEALED.test(file)) continue;
      const source = readFileSync(file, 'utf8').replace(/^\s*(\*|\/\/|\/\*).*$/gm, '');
      // To the end of the tag: `/>`, or a `>` that is not an arrow function's.
      for (const [tag] of source.matchAll(/<(?:input|textarea)\b[\s\S]*?(?:\/>|[^=]>)/g)) {
        if (NOT_TEXT.test(tag)) continue;
        found += 1;
        expect(tag, file).toMatch(/\{\.\.\.PRIVATE_BOX\}|\$\{PRIVATE_BOX_HTML\}/);
      }
      expect(source, file).not.toMatch(/contentEditable|contenteditable=/);
      if (/createElement\(\s*['"`](input|textarea)/.test(source)) {
        found += 1;
        expect(source, file).toContain('Object.entries(PRIVATE_BOX)');
      }
    }
    expect(found).toBeGreaterThanOrEqual(17);
  });
});

const read = (file: string): string => readFileSync(resolve(__dirname, '../..', file), 'utf8');

describe("the alert subscriber's email and key never reach a Clarity recording", () => {
  it('masks every place the alerts panel shows the email address', () => {
    const panel = read('components/AlertsPanel.tsx');
    const shown = [...panel.matchAll(/<span[^>]*>\s*\{(?:prefs\.)?email\}/g)].map((m) => m[0]);
    expect(shown).toHaveLength(3);
    for (const span of shown) expect(span).toContain('data-clarity-mask="true"');
  });

  it('skips Ahrefs and Clarity for a whole calculator visit that arrived with an alert key', () => {
    const main = read('main.tsx');
    expect(main).toContain('const arrivedWithAlertsKey = captureAlertsLinkToken() !== null;');
    expect(main).toMatch(
      /if \(!arrivedWithAlertsKey\) \{\s*afterAppReady\(\(\) => \{\s*startAhrefsAnalytics\(\);\s*startClarity\(\);\s*startAdPixels\(\);/,
    );
  });
});
