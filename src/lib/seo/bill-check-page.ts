/**
 * `/check-a-bill/`: paste a usage export and see what it should have cost.
 *
 * The page is complete without its script except for the check itself: how to
 * get the file, what is compared and what a gap usually means. The script,
 * `src/chrome/bill-check.ts`, reads the file in the visitor's browser.
 */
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

/** What "Try an example" fills in: a month on three vendors' models. */
export const BILL_SAMPLE = `model,input,cached,output
claude-sonnet-5-6,240M,180M,12M
gpt-6-luna,900M,300M,60M
gemini-3.8-flash,150M,0,20M`;

export function renderBillCheckPage(script: string | undefined, lastmod: string, ctx: RenderContext): string {
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Check a bill', path: null },
  ];
  const heading = 'Check an AI bill';
  const description =
    'Paste an OpenAI, Claude or ccusage export to see what each model should have cost, and what other models would. Your file stays in your browser.';
  const link = (path: string, text: string): string => `<a href="${escapeHtml(href(ctx, path))}">${text}</a>`;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${heading}</h1>
        <p class="lede">
          Paste a usage export to see what each model should have cost, and what the same tokens would cost on
          another one. Your file never leaves this browser.
        </p>

        <form id="bc-form" class="card tc bc" data-base="${escapeHtml(href(ctx, '/'))}" hidden>
          <label for="bc-text" class="tc-label">Your usage</label>
          <textarea id="bc-text" class="tc-text" data-clarity-mask="true" rows="8" spellcheck="false" autocomplete="off" aria-describedby="bc-help" placeholder="Paste the export here, or drop the file on this box"></textarea>
          <p id="bc-help" class="muted small">Reads the CSV from OpenAI or the Claude Console, the JSON from ccusage, or a table with the columns model, input, cached and output.</p>
          <label for="bc-file" class="tc-label">Or choose the file</label>
          <input id="bc-file" class="bc-file" type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" />
          <div class="ie-inputs">
            <label class="ie-field"><span>What you were charged (optional)</span><input id="bc-billed" data-clarity-mask="true" inputmode="decimal" autocomplete="off" placeholder="$" /></label>
            <label class="ie-field"><span>Days it covers (optional)</span><input id="bc-days" inputmode="numeric" autocomplete="off" placeholder="Read from the file if it has dates" /></label>
          </div>
          <p class="bc-actions">
            <button type="submit" class="copy-btn bc-check">Check the bill</button>
            <button type="button" id="bc-example" class="copy-btn">Try an example</button>
          </p>
        </form>
        <p id="bc-needs-js" class="note">The check needs JavaScript, because it runs on your computer and not on ours.</p>
        <div id="bc-result" data-clarity-mask="true" aria-live="polite"></div>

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
