import AxeBuilder from '@axe-core/playwright';
import { openAgentRun } from './lib/agent-run';
import { expect, test } from './lib/test';
import { isPhoneHeader, menuSheet, openView } from './lib/nav';

/**
 * Accessibility, audited by axe on every commit.
 *
 * This is the half of the pre-publication audit finding that the layout suite
 * did not close. `src/lib/contrast.test.ts` already checks every accent against
 * every surface, so the gap axe fills is the structural half: landmarks, roles,
 * accessible names, heading order, and controls that a mouse can operate and a
 * screen reader cannot describe.
 *
 * It runs against the built site at every viewport in `playwright.config.ts`,
 * because some of these faults only appear at one width — a nav that collapses
 * into a menu button on a phone is a different tree from the one on a desktop,
 * and only the phone version can have an unlabeled toggle.
 */

/** WCAG 2.2 A and AA: 2.1, plus the size of anything you tap or click. */
const STANDARD = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The app's four views, reached through the nav rather than by URL. */
const VIEWS = ['Estimate', 'Compare', 'Learn', 'Data & Alerts'] as const;

/** Generated pages — the majority of what a visitor actually lands on. */
const GENERATED = [
  { path: '/receipt/', name: 'the Receipt page' },
  { path: '/models/', name: 'model index' },
  { path: '/models/claude-opus-5/', name: 'a model page' },
  { path: '/models/claude-sonnet-5/', name: 'a model page with a price-history chart' },
  { path: '/providers/anthropic/', name: 'a provider page' },
  { path: '/compare/claude-opus-5-vs-gpt-5-5/', name: 'a comparison page' },
  { path: '/app/', name: 'the apps page' },
  { path: '/free-tiers/', name: 'the free-tier comparison' },
  { path: '/changes/', name: 'the price changes page' },
  { path: '/token-counter/', name: 'the token counter' },
  { path: '/claude-token-cost-calculator/', name: 'the Claude calculator' },
  { path: '/images/', name: 'the image prices index' },
  { path: '/images/google-nano-banana-pro/', name: 'an image model page' },
  { path: '/images/compare/', name: 'the image comparison index' },
  {
    path: '/images/compare/alibaba-qwen-image-2-0-pro-vs-google-nano-banana-2/',
    name: 'an image comparison page',
  },
  { path: '/video/', name: 'the video prices index' },
  { path: '/video/google-veo-3-1/', name: 'a video model page' },
  { path: '/video/compare/', name: 'the video comparison index' },
  { path: '/providers/cohere/free/', name: 'a free-tier page' },
  // Every other kind of page, added in the 2026-10-30 sweep (one of each).
  { path: '/writing/what-llm-cost-calculators-get-wrong/', name: 'an article' },
  { path: '/writing/', name: 'the writing index' },
  { path: '/data/', name: 'the open-data page' },
  { path: '/about/', name: 'the about page' },
  { path: '/corrections/', name: 'the corrections page' },
  { path: '/topics/', name: 'the topics page' },
  { path: '/cheapest/', name: 'the cheapest-by-job list' },
  { path: '/cheapest/coding-agent/', name: 'a cheapest-by-job page' },
  { path: '/price-index/', name: 'the price index' },
  { path: '/subscription-or-api/', name: 'the plan-or-API page' },
  { path: '/check-a-bill/', name: 'the bill checker' },
  { path: '/speech-to-text/', name: 'the speech-to-text prices' },
  { path: '/text-to-speech/', name: 'the text-to-speech prices' },
  { path: '/reranking/', name: 're-ranking prices' },
  { path: '/embed/', name: 'the embed page' },
  { path: '/privacy/', name: 'the privacy page' },
  { path: '/terms/', name: 'the terms page' },
  { path: '/accuracy/', name: 'the accuracy page' },
  { path: '/cost-math/', name: 'the cost math page' },
  { path: '/accessibility/', name: 'the accessibility page' },
  // `vite preview` answers an unknown address with the calculator, so the
  // not-found page is asked for by its file name.
  { path: '/404.html', name: 'the not-found page' },
] as const;

/**
 * Report violations as something you can act on.
 *
 * axe's own output is deeply nested and prints as `[Object]` in a terminal,
 * which is how an accessibility suite ends up being ignored. Each line names
 * the rule, the impact, the offending selector and the fix axe suggests.
 */
function report(violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']): string {
  return violations
    .map((v) => {
      const nodes = v.nodes
        .slice(0, 4)
        .map((n) => `      ${n.target.join(' ')}\n        ${n.failureSummary?.split('\n').join(' ')}`)
        .join('\n');
      const more = v.nodes.length > 4 ? `\n      …and ${v.nodes.length - 4} more` : '';
      return `  ${v.id} (${v.impact}) — ${v.help}\n${nodes}${more}`;
    })
    .join('\n');
}

async function audit(page: import('@playwright/test').Page): Promise<void> {
  // Colors fade when the theme changes; one read half way is in neither theme.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(STANDARD).analyze();
  expect(violations.length, `\n${report(violations)}\n`).toBe(0);
}

test.describe('the app', () => {
  for (const view of VIEWS) {
    test(`${view} has no accessibility violations`, async ({ page }) => {
      await page.goto('/');
      await openView(page, view);
      await expect(page.locator('main')).toBeVisible();
      // The catalog arrives over the network and most of the page is rendered
      // from it. Auditing before it lands would audit an empty shell and pass.
      await page.waitForLoadState('networkidle');
      await audit(page);
    });
  }
});

/** An agent run adds its own fields, a chart and a table that `VIEWS` never opens. */
test.describe('an agent run', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no accessibility violations in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await openAgentRun(page, { paidToolCalls: 2 });
      await page.waitForLoadState('networkidle');
      await audit(page);
    });
  }
});

/** What opens on top of the page, which an audit of the page at rest never sees. */
// The answer is drawn in the page's sealed frame, which axe checks as part of the page.
test.describe('a checked bill', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no accessibility violations in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/check-a-bill/');
      const frame = page.frameLocator('iframe[title="Bill checker"]');
      await frame.getByRole('button', { name: 'Try an example' }).click();
      await expect(frame.locator('#bc-result table').first()).toBeVisible();
      await audit(page);
    });
  }
});

test.describe('with something open', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme });

      test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
      });

      test('search', async ({ page }) => {
        await page.getByRole('button', { name: /^Search/ }).click();
        await page.getByRole('combobox', { name: 'Search models and commands' }).fill('claude');
        await expect(page.getByRole('option').first()).toBeVisible();
        await audit(page);
      });

      test('the guided tour', async ({ page }) => {
        await page.goto('/#tour');
        await expect(page.getByRole('dialog', { name: 'Choose your models' })).toBeVisible();
        await audit(page);
      });

      test('the appearance settings', async ({ page }) => {
        if (isPhoneHeader(page)) await page.getByRole('button', { name: 'Menu', exact: true }).click();
        else await page.getByRole('button', { name: 'Appearance options' }).click();
        await audit(page);
      });

      test('a help note', async ({ page }) => {
        await page.locator('.hint').first().click();
        await expect(page.locator('.hint-pop')).toBeVisible();
        await audit(page);
      });
    });
  }
});

test.describe('the generated pages', () => {
  for (const { path, name } of GENERATED) {
    test(`${name} has no accessibility violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await audit(page);
    });
  }
});

/**
 * The same audit in the dark theme, which is a different set of colors on every
 * page and was never audited: the 2026-10-30 sweep found the ticker's amber,
 * green and dimmed text all under 4.5:1 there, on every page, because the bar
 * is `--ink` and turns light. With no choice saved, the theme follows the
 * operating system, so asking for a dark color scheme is how a dark-mode
 * visitor arrives.
 */
test.describe('in the dark theme', () => {
  test.use({ colorScheme: 'dark' });

  for (const view of VIEWS) {
    test(`${view} has no accessibility violations`, async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await openView(page, view);
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await audit(page);
    });
  }

  for (const { path, name } of GENERATED) {
    test(`${name} has no accessibility violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.locator('main')).toBeVisible();
      await audit(page);
    });
  }
});

/**
 * Dark chosen with the header's switch on a computer set to light. The browser's
 * own colors (a link with no style, for one) follow the computer, so this is a
 * third set of colors: Compare's source links were navy on black here while both
 * audits above passed.
 */
test.describe('in the dark theme chosen by hand on a light computer', () => {
  test.use({ colorScheme: 'light' });

  for (const view of VIEWS) {
    test(`${view} has no accessibility violations`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('ps.theme', 'dark'));
      await page.goto('/');
      await openView(page, view);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.waitForLoadState('networkidle');
      if (isPhoneHeader(page)) {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await expect(menuSheet(page).locator('[aria-current="page"]')).toHaveText(view);
        await page.keyboard.press('Escape');
      } else {
        await expect(page.locator('nav[aria-label="Main"] [aria-current="page"]')).toHaveText(view);
      }
      await audit(page);
    });
  }
});

/**
 * The generated pages with a theme chosen by hand against the computer's, both
 * ways round. Their buttons took their text color from the computer while the
 * button itself followed the choice, so a dark-theme visitor on a light computer
 * got white on pale blue. Nothing above could see it: every other run lets the
 * two agree.
 */
for (const [chosen, computer] of [
  ['dark', 'light'],
  ['light', 'dark'],
] as const) {
  test.describe(`generated pages in the ${chosen} theme chosen by hand on a ${computer} computer`, () => {
    test.use({ colorScheme: computer });

    for (const { path, name } of GENERATED) {
      test(`${name} has no accessibility violations`, async ({ page }) => {
        await page.addInitScript((theme) => localStorage.setItem('ps.theme', theme), chosen);
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', chosen);
        await expect(page.locator('main')).toBeVisible();
        await audit(page);
      });
    }
  });
}
