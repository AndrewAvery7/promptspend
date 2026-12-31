import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { siteFaq } from '@/lib/seo/faq';
import { updateLedger } from '@/lib/seo/ledger';
import { appPage, headWords, informationPage, jsxWords, receiptPage, writtenPages } from './written-pages';

const alerts = (body: string, updated = '2026-12-02') =>
  `---\nslug: alerts\ntitle: T\ndescription: D\nheading: H\nupdated: ${updated}\n---\n\n${body}\n`;

const receipt = (hero: string, html = '<title>PromptSpend It</title>') =>
  receiptPage({
    'receipt/index.html': html,
    'src/receipt/ReceiptHero.tsx': hero,
    'src/receipt/ReceiptPage.tsx': '',
    'src/receipt/ReceiptObject.tsx': '',
    'src/receipt/ShareReceiptBuilder.tsx': '',
    'packages/core/src/receipt/spec.ts': '',
  });

describe('the pages written by hand', () => {
  // The fault: /alerts/ was rewritten on December 29 and kept its old date,
  // because the date was a line somebody had to remember to edit.
  it('re-dates an information page when its words change and its typed date does not', () => {
    const before = updateLedger({}, [informationPage(alerts('It stores only your address.'))], '2026-12-02');
    const after = updateLedger(before, [informationPage(alerts('It also stores a code.'))], '2026-12-29');
    expect(after['/alerts/']).toMatchObject({ published: '2026-12-02', lastmod: '2026-12-29' });
  });

  it('leaves the date alone for a new review date or other line endings', () => {
    const raw = alerts('One.\n\nTwo.');
    const { fingerprint } = informationPage(raw);
    expect(informationPage(alerts('One.\n\nTwo.', '2026-12-29')).fingerprint).toBe(fingerprint);
    expect(informationPage(raw.replace(/\n/g, '\r\n')).fingerprint).toBe(fingerprint);
  });

  it('re-dates PromptSpend It for its words and its title, not for its code', () => {
    const page = receipt('const a = <h1 className="x">See what it cost.</h1>;');
    expect(receipt('/* moved */ const b = <h1 className="y">See what it cost.</h1>;')).toEqual(page);
    expect(receipt('const a = <h1 className="x">See the price.</h1>;')).not.toEqual(page);
    expect(receipt('const a = <h1 className="x">See what it cost.</h1>;', '<title>New</title>')).not.toEqual(
      page,
    );
  });

  // The fault: /app/ said September 23 after its privacy paragraph was rewritten on December 29.
  it('re-dates the app page for its words and its title, not for its markup or the shared footer', () => {
    const html = (body: string, title = 'Apps', footer = '') =>
      `<title>${title}</title><main id="main">${body}</main><footer>${footer}</footer>`;
    const before = updateLedger({}, [appPage(html('<p>Sent to Google.</p>'))], '2026-09-23');
    const same = appPage(html('<p class="x">Sent to\n  Google.</p>', 'Apps', 'New link'));
    expect(updateLedger(before, [same], '2026-12-29')).toEqual(before);
    for (const changed of [html('<p>Sent to Google and Meta.</p>'), html('<p>Sent to Google.</p>', 'New')])
      expect(updateLedger(before, [appPage(changed)], '2026-12-29')['/app/']).toMatchObject({
        published: '2026-09-23',
        lastmod: '2026-12-29',
      });
    expect(() => appPage('<p>no main</p>')).toThrow(/no <main>/);
  });

  it('reads the words out of a component and the head of a page', () => {
    expect(jsxWords('const a = <p title="no">One <b>two</b>\n  {count} three</p>; // four')).toEqual([
      'One',
      'two',
      'three',
    ]);
    expect(
      headWords(
        '<title>A</title><meta name="description" content="B" /><meta property="og:title" content="C" />',
      ),
    ).toEqual(['A', 'B', 'C']);
  });

  it('finds every information page, PromptSpend It and the app page in the repository', async () => {
    const paths = (await writtenPages(resolve(__dirname, '../..'), siteFaq())).map((page) => page.path);
    expect(paths).toEqual(expect.arrayContaining(['/alerts/', '/privacy/', '/faq/', '/receipt/', '/app/']));
    expect(new Set(paths).size).toBe(paths.length);
  });
});
