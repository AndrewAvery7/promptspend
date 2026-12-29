import { describe, expect, it } from 'vitest';
import type { ChangeSet, PriceChange } from '../changes';
import { renderDigest, renderInstantAlert } from './render';

const links = {
  siteUrl: 'https://example.test/',
  unsubscribeUrl: 'https://example.test/u',
  preferencesUrl: 'https://example.test/p',
};

const change = (overrides: Partial<PriceChange> = {}): PriceChange => ({
  modelId: 'model-one',
  displayName: 'Model One',
  provider: 'Vendor',
  kind: 'price',
  before: { input: 5, output: 30 },
  after: { input: 5, output: 48 },
  ...overrides,
});

const set = (...changes: PriceChange[]): ChangeSet => ({
  eventId: 'prices-0123456789',
  generatedAt: '2026-12-28T07:22:00.000Z',
  changes,
});

describe('the instant alert', () => {
  /** This exact change used to go out with the subject "Model One price down". */
  it('never says down for a price that went up', () => {
    const mail = renderInstantAlert(set(change()), links);
    expect(mail.subject).toBe('Model One output price up 60%');
    expect(mail.html).not.toMatch(/down/i);
    expect(mail.text).toContain('Detected December 28 in the daily price check.');
  });

  it('does not claim to have detected an ending that only a date announced', () => {
    const ended = (promotion: object) =>
      change({ promotion: { event: 'ended', until: '2026-12-31', ...promotion } });
    const text = (...changes: PriceChange[]) =>
      renderInstantAlert({ ...set(...changes), generatedAt: '2027-01-01T13:17:00.000Z' }, links).text;

    expect(text(ended({}))).toContain("The vendor's stated end date was December 31.");
    expect(text(ended({}))).not.toMatch(/detected|daily price check/i);
    expect(text(ended({ checkedOn: '2027-01-01' }))).toContain(
      "The vendor's stated end date was December 31. Our check of its pricing page on January 1 found the standard price.",
    );
    // Together with something the check did find, each is described as what it is.
    expect(text(change(), ended({}))).toContain(
      "Detected January 1 in the daily price check. Endings follow the vendor's stated end date.",
    );
  });

  it('carries the promotion in the subject, the HTML and the plain text', () => {
    const mail = renderInstantAlert(
      set(
        change({
          before: { input: 0.75, output: 3.75 },
          after: { input: 1.5, output: 7.5 },
          promotion: { event: 'ended', until: '2026-12-31' },
        }),
      ),
      links,
    );
    expect(mail.subject).toBe('Model One promotion ended: price up 100%');
    for (const part of [mail.html, mail.text]) {
      expect(part).toMatch(
        /promotion ended December 31\. Input \$0\.75 → \$1\.50, output \$3\.75 → \$7\.50/i,
      );
    }
  });

  it('escapes a name that carries markup', () => {
    const mail = renderInstantAlert(set(change({ displayName: '<b>x</b>' })), links);
    expect(mail.html).not.toContain('<b>x</b>');
  });

  it('keeps a long subject to one readable line', () => {
    const mail = renderInstantAlert(set(change({ displayName: 'Long '.repeat(60) })), links);
    expect(mail.subject.length).toBeLessThanOrEqual(110);
  });
});

describe('the digest', () => {
  it('says what a move does to three ordinary monthly bills', () => {
    const { text, html } = renderDigest(
      [set(change({ before: { input: 5, output: 30 }, after: { input: 10, output: 30 } }))],
      links,
    );
    // Worked out by hand. A chatbot conversation is 26,700 tokens in and 5,400 out:
    // $0.2955 before and $0.429 after, 75,000 times a month.
    for (const part of [text, html]) expect(part).toContain('Support chatbot $22,163 → $32,175');
    expect(text).toContain('before caching or batch discounts');
  });

  it('lists promotions about to end, and leaves both parts out when there is nothing in them', () => {
    const ending = {
      modelId: 'model-two',
      displayName: 'Model Two',
      until: '2027-01-03',
      now: { input: 0.05, output: 0.25 },
      standard: { input: 0.1, output: 0.5 },
    };
    expect(renderDigest([], links, null, [ending]).text).toContain(
      'Model Two, through January 3: $0.05 → $0.10 input, $0.25 → $0.50 output per 1M tokens, unless it is extended',
    );
    expect(renderDigest([], links).text).not.toMatch(/monthly bill|ending soon/);
  });

  it('claims nothing it has not checked in a quiet week', () => {
    const mail = renderDigest([], links);
    expect(mail.subject).toBe('A quiet week in LLM pricing');
    expect(mail.text).toContain('Nothing moved in the models you follow this week.');
    expect(mail.html + mail.text).not.toMatch(/every source|agree/i);
  });

  it('counts models, not reports, and shows a round trip as one', () => {
    const up = { ...set(change()), generatedAt: '2026-12-22T07:00:00.000Z' };
    const back = set(change({ before: { input: 5, output: 48 }, after: { input: 5, output: 30 } }));
    const mail = renderDigest([up, back], links);
    expect(mail.subject).toBe('This week in LLM pricing: 1 price change');
    expect(mail.text).toContain('moved and came back. Output $30 → $48 → $30');
  });
});
