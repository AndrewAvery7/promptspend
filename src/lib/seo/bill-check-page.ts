/**
 * `/check-a-bill/`: paste a usage export and see what it should have cost.
 *
 * The page is complete without its script except for the check itself: how to
 * get the file, what is compared and what a gap usually means. The boxes and the
 * result are in a sealed frame the page's own scripts cannot open, so that the
 * measuring tags cannot either: `src/chrome/bill-check.ts` says how and why.
 */
import { BILL_SAMPLE } from '../usage/sample';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  href,
  layout,
  type RenderContext,
} from './render';

export const BILL_CHECK_PATH = '/check-a-bill/';

export function renderBillCheckPage(script: string | undefined, lastmod: string, ctx: RenderContext): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Check a bill', path: null },
  ];
  const heading = 'Check an AI bill';
  const description =
    'Paste an OpenAI, Claude or ccusage export to see what each model should have cost, and what other models would. Your file and figures stay in your browser.';
  const link = (path: string, text: string): string => `<a href="${escapeHtml(href(ctx, path))}">${text}</a>`;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">
          Paste a usage export to see what each model should have cost, and what the same tokens would cost on
          another one. Your file, your figures and the result stay in this browser: they are kept in a sealed part
          of the page that our visit statistics cannot read. ${link('/privacy/', 'What the site does collect')}.
        </p>

        <div id="bc-frame" class="bc-frame" data-base="${escapeHtml(href(ctx, '/'))}"></div>
        <p id="bc-needs-js" class="note">The check needs JavaScript, because it runs on your computer and not on ours. If the boxes do not appear, reload the page.</p>

        <h2 id="get-the-file">Where to get the file</h2>
        <ul>
          <li><strong>OpenAI:</strong> open the usage page of the API platform, group by model, and export the activity as CSV. The cost export has no tokens in it, so it cannot be checked.</li>
          <li><strong>Claude:</strong> open the usage page of the Claude Console and export it as CSV.</li>
          <li><strong>Claude Code and other coding tools:</strong> run <code>ccusage daily --json</code> and paste what it prints.</li>
          <li><strong>Google and everyone else:</strong> type one line per model from your bill, like the example below. Numbers such as <code>1.2M</code> work.</li>
        </ul>
        <pre id="bc-sample" tabindex="0">${escapeHtml(BILL_SAMPLE)}</pre>

        <h2 id="how">How it is worked out</h2>
        <p>
          Each kind of token is multiplied by ${link('/models/', 'today’s list price')} for that model: new input, cached
          input, cache writes and output, with the batch discount where the file says batch. In a table of your own,
          count cached tokens inside the input, as OpenAI does. The ${link('/cost-math/', 'same tested sums')} are behind
          the calculator.
        </p>
        <p>
          It does not know about tax, credits, a price you negotiated, web searches and other tools, or a regional or
          priority service. Some models charge more for long prompts, and a total cannot show which prompts were long.
          If prices changed during the period, today’s are used for all of it.
        </p>
        <p class="actions"><a class="cta" href="${escapeHtml(href(ctx, '/'))}">Estimate next month instead</a></p>
      </main>`;

  return layout(ctx, {
    pageType: 'feature',
    path: BILL_CHECK_PATH,
    title: 'Check an AI bill: what your tokens should have cost',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, BILL_CHECK_PATH),
      {
        '@type': 'WebPage',
        name: heading,
        url: absolute(ctx, BILL_CHECK_PATH),
        description,
        dateModified: lastmod,
      },
    ],
    body,
    ...(script ? { scripts: [script] } : {}),
  });
}
