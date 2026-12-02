import { test as base, expect, type BrowserContext } from '@playwright/test';

export { expect };
export type { Page, Request } from '@playwright/test';

/**
 * The footer's outside badges, answered locally in every browser test.
 *
 * Three footer images come from servers that are not ours: LaunchNest's and
 * Wellknown's badges, and the mcptry badge relayed by promptspend.dev. A page's
 * "load" event waits for every image, so whenever one of those servers is slow
 * the test waits with it. On 2026-12-02 wellknown.network took 74 seconds to
 * answer for its badge; eight unrelated page tests timed out at 30 seconds, one
 * of them on both tries, and a wording-only pull request went red.
 *
 * A browser test checks this site, not whether a listing site is up, so the
 * badge requests are still made (privacy.spec.ts and receipt.spec.ts watch
 * them, and they keep their exact URLs) but are answered here at once with a
 * blank image that lays out exactly as the real badge does. A spec that registers its own `page.route` still wins: page routes are
 * consulted before this context route.
 */
const OUTSIDE_BADGE =
  /^https:\/\/(launchnest\.io\/(badge|brand\/badges)\/|wellknown\.network\/agents\/promptspend-mcp\/badge\.svg|promptspend\.dev\/status\/mcptry\.svg)/;

// No width, height or viewBox: an image with no shape of its own takes the
// proportions of its img's width and height attributes, so a 274x28 badge still
// lays out at 274x28. (A 1x1 image squeezed the Wellknown badge into a 28px
// square and its link failed the 44px tap-target check.)
const BLANK_SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

/**
 * Answer the outside badges in a context a test opened itself, such as the
 * no-JavaScript checks' `browser.newContext({ javaScriptEnabled: false })`.
 * The automatic fixture below covers only the default context.
 */
export async function answerOutsideBadgesLocally(context: BrowserContext): Promise<void> {
  await context.route(OUTSIDE_BADGE, (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: BLANK_SVG }),
  );
}

export const test = base.extend<{ outsideBadgesAnsweredLocally: void }>({
  outsideBadgesAnsweredLocally: [
    async ({ context }, use) => {
      await answerOutsideBadgesLocally(context);
      await use();
    },
    { auto: true },
  ],
});
