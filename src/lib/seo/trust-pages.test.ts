/**
 * What PromptSpend says about itself, read off the pages and held to the code.
 *
 * These pages are written by hand, so nothing else notices when one stops being
 * true: a tag is added, a limit moves, a license changes, or a page loses the
 * link that made it findable.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CODE_LICENSE, DATA_LICENSE } from '../license';
import { ACCESSIBILITY_PATH, PRIVACY_PATH, SUPPORT_PATH, TERMS_PATH } from '../links';

const read = (path: string): string => readFileSync(resolve(__dirname, '../../..', path), 'utf8');
const page = (slug: string): string => read(`src/content/information/${slug}.md`);

const OPERATOR = 'Crestwood Holdings Management LLC';

/** The words of a page: no frontmatter, tables, code or link targets. */
function prose(markdown: string): string[] {
  return markdown
    .replace(/^---[\s\S]*?\n---\n/, '')
    .split(/\n\s*\n|\n(?=(?:- |\d+\. ))/)
    .map((block) => block.trim())
    .filter((block) => block && !/^[#|`]/.test(block))
    .map((block) => block.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, ''));
}

describe('who runs PromptSpend', () => {
  it.each(['about', 'terms', 'privacy', 'support'])('is named on /%s/', (slug) => {
    expect(page(slug)).toContain(OPERATOR);
  });

  it('is reachable from each trust page to the others', () => {
    const paths = {
      about: '/about/',
      terms: TERMS_PATH,
      privacy: PRIVACY_PATH,
      accessibility: ACCESSIBILITY_PATH,
      support: SUPPORT_PATH,
    };
    const links: Record<string, (keyof typeof paths)[]> = {
      about: ['terms', 'privacy', 'accessibility'],
      privacy: ['terms', 'about', 'accessibility', 'support'],
      support: ['terms', 'privacy', 'about', 'accessibility'],
      accessibility: ['privacy', 'about', 'support'],
      terms: ['privacy'],
    };
    for (const [from, targets] of Object.entries(links))
      for (const target of targets)
        expect(page(from), `${from} to ${target}`).toContain(`](${paths[target]})`);
  });
});

describe('the footer', () => {
  // SiteChrome.test.tsx holds the calculator's footer and the generated one to the same links.
  const footers = {
    calculator: read('src/components/SiteFooter.tsx'),
    generated: read('src/lib/seo/render.ts'),
  };

  it('links the terms, the accuracy scoreboard, the cost math tests and the accessibility page', () => {
    for (const name of ['TERMS', 'ACCURACY', 'COST_MATH', 'ACCESSIBILITY']) {
      expect(footers.calculator).toContain(`href={${name}_URL}`);
      expect(footers.generated).toContain(`href(ctx, ${name}_PATH)`);
    }
  });
});

describe('the terms', () => {
  it('state the licenses the rest of the site states', () => {
    expect(page('terms')).toContain(CODE_LICENSE.url);
    expect(page('terms')).toContain(DATA_LICENSE.url);
    expect(page('terms')).toContain(DATA_LICENSE.credit);
  });

  it('state the API limit the API enforces', () => {
    const limit = /"simple":\s*\{\s*"limit":\s*(\d+),\s*"period":\s*60/.exec(read('api/wrangler.jsonc'))?.[1];
    expect(limit).toBeDefined();
    expect(page('terms')).toContain(`${limit} requests a minute`);
  });

  it('promise nothing a lawyer has not seen: no court, arbitration or governing law', () => {
    expect(page('terms')).not.toMatch(/arbitrat|jurisdiction|governing law|class action|indemnif/i);
  });
});

describe('the privacy page', () => {
  const policy = page('privacy');
  /** The table rows, which are what most people will read. */
  const rows = policy.split('\n').filter((line) => line.startsWith('|'));

  it('has a table row for every company the website and apps report to', () => {
    for (const company of [
      'Google Analytics',
      'Microsoft Clarity',
      'Meta Pixel',
      'LinkedIn Insight Tag',
      'Ahrefs Web Analytics',
      'Cloudflare Web Analytics',
      'LaunchNest and Wellknown',
      'Google Analytics (Firebase)',
      'Meta (Facebook SDK)',
    ])
      expect(
        rows.some((row) => row.startsWith(`| ${company} `)),
        company,
      ).toBe(true);
  });

  it('says first which companies get the numbers you enter, and that nothing asks first', () => {
    const summary = policy.slice(
      policy.indexOf('## The short version'),
      policy.indexOf('## Who receives what'),
    );
    for (const company of ['Google', 'Microsoft', 'Meta', 'LinkedIn', 'Ahrefs'])
      expect(summary).toContain(company);
    expect(summary).toContain(
      'It does not ask first, it has no off switch, and it ignores Global Privacy Control.',
    );
    // Hidden text boxes do not hide the numbers: they are in the address too.
    expect(summary).toContain('The numbers you type still reach Microsoft');
  });

  it('never says a switch stops everything while the Facebook SDK still loads', () => {
    expect(read('apps/mobile/src/lib/adTools.ts')).toContain('may fetch its settings from Meta');
    expect(policy).not.toMatch(/stops all of it|stops everything/i);
    for (const text of [policy, page('support')]) {
      expect(text).toMatch(/does not stop Meta's code from loading|not stop Meta's code from loading/);
      expect(text).toContain("Meta your phone's IP address");
    }
  });

  it('says Ahrefs gets the address without the numbers, except the page you came from', () => {
    const row = rows.find((line) => line.startsWith('| Ahrefs Web Analytics '));
    expect(row).toContain('Page address without your numbers');
    expect(row).toContain('the address you came from');
  });

  it('names every cookie and stored item the live site was seen to set', () => {
    // Read in a clean browser on 2026-12-29: home, the model list, this page.
    const table = policy.slice(
      policy.indexOf('## Cookies and browser storage'),
      policy.indexOf('## How to block'),
    );
    for (const name of [
      ...['_ga', '_ga_P27XJ53BH9', '_clck', '_clsk', '_cltk', '_fbp', 'li_adsId'],
      ...['lastExternalReferrer', 'lastExternalReferrerTime', 'CLID', 'MUID', 'ANONCHK', 'MR', 'SM', 'SRM_B'],
      ...['li_sugr', 'bcookie', 'lidc', 'UserMatchHistory', 'AnalyticsSyncHistory'],
    ])
      expect(table, name).toContain(`\`${name}\``);
  });

  it('owns up to the log of alerts sent, for as long as the alert service keeps one', () => {
    const days = /pruneDeliveryLog\(db: D1Database, keepDays = (\d+)\)/.exec(
      read('worker/src/db/outbox.ts'),
    )?.[1];
    expect(days).toBe('365');
    expect(policy).toContain('kept for up to a year, even after you unsubscribe');
  });
});

describe('the note beside the estimator', () => {
  it('says where the numbers go, not only that pasted text stays', () => {
    const note = /Pasted text stays in your browser\.([\s\S]*?)<\/span>/.exec(
      read('src/components/WaysToFillIn.tsx'),
    )?.[1];
    for (const company of ['Google', 'Microsoft', 'Meta', 'LinkedIn', 'Ahrefs'])
      expect(note).toContain(company);
    expect(note).toContain('PRIVACY_URL');
  });
});

describe('the accessibility page', () => {
  it('says plainly what nobody has tested, for as long as that is so', () => {
    expect(page('accessibility')).toContain(
      'Nobody who uses a screen reader every day has tested PromptSpend',
    );
    expect(page('accessibility')).toContain('We do not meet all of it yet.');
  });
});

describe('independence', () => {
  it('holds for every vendor link: none carries a referral code', () => {
    const files = readdirSync(resolve(__dirname, '../../../public/data')).filter((name) =>
      name.endsWith('.json'),
    );
    const urls = [...files.map((name) => `public/data/${name}`), 'data/free-tiers.json'].flatMap(
      (file) => read(file).match(/https?:\/\/[^\s"\\)]+/g) ?? [],
    );
    expect(urls.length).toBeGreaterThan(100);
    expect(urls.filter((url) => /[?&](?:ref|via|aff|affiliate|partner|referral|tag)=/i.test(url))).toEqual(
      [],
    );
  });
});

describe('the trust pages can be read', () => {
  it.each(['about', 'terms', 'privacy', 'support', 'accessibility'])(
    '/%s/ has short sentences and short paragraphs',
    (slug) => {
      const blocks = prose(page(slug));
      const long = blocks.filter((block) => block.split(/\s+/).length > 110);
      expect(long.map((block) => block.slice(0, 60))).toEqual([]);
      const sentences = blocks.flatMap((block) => block.split(/(?<=[.!?:])\s+(?=[A-Z])/));
      const words = sentences.reduce((sum, sentence) => sum + sentence.split(/\s+/).length, 0);
      expect(words / sentences.length).toBeLessThan(17);
    },
  );
});

describe('the store answers kept in the repository', () => {
  const pack = read('docs/STORE_RELEASE_PACKAGE.md');

  it('names every event the app sends', () => {
    const source = read('apps/mobile/src/lib/usageStats.ts');
    const events = new Set([...source.matchAll(/^ {2}\| \{ name: '([a-z_]+)'/gm)].map((match) => match[1]!));
    expect(events.size).toBeGreaterThan(0);
    for (const event of events) expect(pack, event).toContain(`\`${event}\``);
  });

  it('marks the three advertising types linked and tracking, and says data can be deleted', () => {
    for (const type of ['Product Interaction', 'Device ID', 'Coarse Location']) {
      const row = pack.split('\n').find((line) => line.startsWith(`| ${type} `));
      expect(
        row
          ?.split('|')
          .slice(3, 5)
          .map((cell) => cell.trim()),
        type,
      ).toEqual(['Yes', 'Yes']);
    }
    expect(pack).toMatch(/request that their data is deleted\? \*\*Yes\*\*/);
    expect(page('support')).toContain('## Delete your data');
  });

  it('gives the version the app is on', () => {
    const version = JSON.parse(read('apps/mobile/app.json')).expo.version as string;
    expect(pack).toMatch(new RegExp(`\\| Version +\\| ${version.replaceAll('.', '\\.')} `));
  });
});
