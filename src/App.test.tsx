import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { Catalog } from '@/lib/pricing/catalog';
import { SCHEMA_VERSION, type PricingCatalog } from '@/lib/pricing/types';

/**
 * Pin the alerts API to "not configured" for this suite.
 *
 * Without this the branch under test depends on whether a developer happens to
 * have a `.env.local` — the assertion below would pass on CI and fail on the
 * machine of anyone pointing a local build at a real worker. The configured
 * branch is covered in AlertsPanel.test.tsx, which mocks the opposite value.
 */
vi.mock('@/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config')>()),
  ALERTS_API: '',
}));

/** The build's own copy of the prices: absent unless a test puts one here. */
const savedCopy = vi.hoisted(() => ({ load: null as null | (() => Promise<unknown>) }));
vi.mock('@/lib/pricing/saved-catalog', () => ({
  loadSavedCatalog: () => savedCopy.load?.() ?? Promise.reject(new Error('no saved copy')),
}));

const CATALOG: PricingCatalog = {
  schemaVersion: SCHEMA_VERSION,
  generatedAt: '2026-08-01T06:00:00.000Z',
  providers: [
    { id: 'anthropic', name: 'Anthropic', country: 'US' },
    { id: 'deepseek', name: 'DeepSeek', country: 'CN' },
  ],
  models: [
    {
      id: 'claude-sonnet-5',
      providerId: 'anthropic',
      displayName: 'Claude Sonnet 5',
      status: 'current',
      contextWindow: 1_000_000,
      pricing: { input: 3, output: 15, cachedInput: 0.3, cacheWrite: 3.75 },
      tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: true, vision: true },
      capabilityIndex: 90,
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://www.anthropic.com/pricing',
      },
    },
    {
      id: 'deepseek-deepseek-v3.2',
      providerId: 'deepseek',
      displayName: 'DeepSeek V3.2',
      status: 'current',
      contextWindow: 163_840,
      pricing: { input: 0.28, output: 0.4 },
      // The model the page opens on. It has figures for plain text and for code, as Claude does.
      tokenizer: {
        kind: 'approx',
        charsPerToken: 3.4,
        cjkCharsPerToken: 1.7,
        proseCharsPerToken: 4.2,
        codeCharsPerToken: 2.7,
      },
      capabilities: { reasoning: true, vision: false },
      capabilityIndex: 74,
      provenance: { source: 'litellm', lastVerified: '2026-08-01' },
    },
  ],
};

// The app fetches these when first opened. Loaded here once, so a slow machine
// spends that time before the tests and not inside one's one-second wait.
beforeAll(() =>
  Promise.all([
    import('@/components/HomeBelow'),
    import('@/components/result-blocks'),
    import('@/components/CompareView'),
    import('@/components/LearnView'),
    import('@/components/DataView'),
  ]),
);

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  savedCopy.load = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(CATALOG), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(screen.getByText(/Know your AI API bill/)).toBeInTheDocument());
}

describe('App', () => {
  it('loads the catalog and prices every selected model', async () => {
    await renderApp();
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText('DeepSeek V3.2')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('CHEAPEST')).toBeInTheDocument();
  });

  it('shows the premium over the cheapest option in the second card', async () => {
    await renderApp();
    const cards = screen.getAllByRole('article');
    expect(within(cards[1]!).getByText(/^\+\$/)).toBeInTheDocument();
  });

  it('explains the numbers as they change', async () => {
    await renderApp();
    // Whichever side costs more is the one named.
    expect(screen.getByText(/^(Output|Input) is/)).toBeInTheDocument();
    expect(screen.getByText(/Re-sent history is/)).toBeInTheDocument();
  });

  it('recomputes when the workload changes', async () => {
    await renderApp();
    const before = screen.getAllByRole('article')[0]!.textContent;

    // A longer conversation resends more history, so cost must rise.
    fireEvent.change(screen.getByLabelText('Turns per conversation'), { target: { value: '20' } });

    await waitFor(() => {
      expect(screen.getAllByRole('article')[0]!.textContent).not.toBe(before);
    });
  });

  it('takes exact amounts, well past where the sliders stop', async () => {
    const user = userEvent.setup();
    await renderApp();
    const enter = async (label: string, text: string) => {
      const box = screen.getByLabelText<HTMLInputElement>(label);
      await user.clear(box);
      await user.type(box, text);
    };
    await enter('Conversations per day, exact number', '200,000');
    await enter('Turns per conversation, exact number', '45');
    await enter('System prompt, exact tokens', '1275');
    await enter('Monthly active users', '5000');

    await waitFor(() => {
      expect(window.location.search).toMatch(/cpd=200000/);
      expect(window.location.search).toMatch(/[?&]t=45/);
      expect(window.location.search).toMatch(/sys=1275/);
      expect(window.location.search).toMatch(/mau=5000/);
    });
    // The sliders say the real amount even where their track has run out.
    expect(screen.getByLabelText('Conversations per day')).toHaveAttribute(
      'aria-valuetext',
      '200,000 conversations a day',
    );
    expect(screen.getByLabelText('System prompt')).toHaveAttribute('aria-valuetext', '1,275 tokens');
  });

  it('switches a field to pasted text and counts it', async () => {
    const user = userEvent.setup();
    await renderApp();

    const pasteButtons = screen.getAllByRole('button', { name: 'Paste text' });
    await user.click(pasteButtons[0]!);
    const textarea = screen.getByPlaceholderText(/Paste your actual system prompt/);
    await user.type(textarea, 'You are a helpful assistant.');

    await waitFor(() => {
      expect(screen.getByText(/≈ \d+ tok · est/)).toBeInTheDocument();
    });
  });

  it('says what a pasted prompt was read as, once the line reader has loaded', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getAllByRole('button', { name: 'Paste text' })[0]!);
    const textarea = screen.getByPlaceholderText(/Paste your actual system prompt/);
    const code =
      'export function total(items) {\n  return items.reduce((sum, item) => sum + item.price, 0);\n}\n';
    fireEvent.change(textarea, { target: { value: code.repeat(3) } });
    await waitFor(() => {
      expect(screen.getByText(/≈ \d+ tok · est, read as code/)).toBeInTheDocument();
    });
    fireEvent.change(textarea, {
      target: {
        value: 'You are a careful assistant for a small accounting firm. Answer briefly and plainly. '.repeat(
          2,
        ),
      },
    });
    await waitFor(() => {
      expect(screen.getByText(/≈ \d+ tok · est, read as plain text/)).toBeInTheDocument();
    });
  });

  it('fills the workload from an example and lets go of it once edited', async () => {
    const user = userEvent.setup();
    await renderApp();
    const chip = screen.getByRole('button', { name: 'Coding assistant' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');

    await user.click(chip);

    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Turns per conversation')).toHaveValue('10');
    await waitFor(() => {
      expect(window.location.search).toMatch(/sys=2500/);
      expect(window.location.search).toMatch(/cpd=500/);
    });
    // Only one of the coding suggestions is in this two-model test catalog, so
    // the comparison the visitor already had is kept rather than cut to one card.
    expect(screen.getAllByRole('article')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Turns per conversation'), { target: { value: '12' } });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the shareable URL in step with the scenario', async () => {
    await renderApp();
    await waitFor(() => {
      expect(window.location.search).toMatch(/m=/);
      expect(window.location.search).toMatch(/sys=800/);
    });
  });

  /**
   * The emailed preferences link is `/?alerts=<token>`, and it arrived at a page
   * that had already destroyed it: the URL writer rebuilt the whole query string
   * from the scenario, so every parameter it did not own was silently dropped.
   * The link appeared to work — it just landed on the estimator with nothing
   * selected and no way to tell why.
   */
  it('does not destroy query parameters the scenario does not own', async () => {
    window.history.replaceState(null, '', '/?utm_source=newsletter');
    await renderApp();

    await waitFor(() => expect(window.location.search).toMatch(/sys=800/));
    expect(window.location.search).toMatch(/utm_source=newsletter/);
  });

  it('restores a scenario from the URL', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&t=12&sys=1500');
    await renderApp();
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByLabelText<HTMLInputElement>('Turns per conversation, exact number').value).toBe('12');
  });

  it('adds and removes models from the comparison', async () => {
    const user = userEvent.setup();
    await renderApp();

    const list = screen.getByRole('group', { name: 'Available models' });
    const boxes = within(list).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.filter((box) => box.checked)).toHaveLength(2);

    await user.click(boxes[0]!);
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.click(boxes[0]!);
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
  });

  /**
   * The country filter, from the reader's side.
   *
   * The flag beside every provider answered "where is this one from?" and
   * nothing else; the question people actually arrive with is "show me only the
   * ones from China". Filtering is a *view*: the models already ticked stay
   * ticked and keep their cost cards, because hiding a row is not the same as
   * deciding it is no longer wanted.
   */
  it('narrows the model picker to a chosen country and back', async () => {
    const user = userEvent.setup();
    await renderApp();

    const list = screen.getByRole('group', { name: 'Available models' });
    // Behind one button, so the list is the first thing under the search box.
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const filter = screen.getByRole('group', { name: 'Show models from these countries' });
    expect(within(list).getByText('Claude Sonnet 5')).toBeInTheDocument();
    expect(within(filter).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(filter).getByRole('button', { name: /^CN/ }));

    expect(within(list).queryByText('Claude Sonnet 5')).not.toBeInTheDocument();
    expect(within(list).getByText('DeepSeek V3.2')).toBeInTheDocument();
    expect(within(filter).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    // Hidden, not unpicked: both cost cards are still there.
    expect(screen.getAllByRole('article')).toHaveLength(2);
    // The button says a filter is on, for when the filters are folded away again.
    expect(screen.getByRole('button', { name: 'Filters 1 on' })).toBeInTheDocument();

    await user.click(within(filter).getByRole('button', { name: 'All' }));
    expect(within(list).getByText('Claude Sonnet 5')).toBeInTheDocument();
  });

  it('opens the command palette on Ctrl+K', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
  });

  it('runs the guided tour in a card that stays on screen', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(within(document.querySelector('header')!).getByRole('button', { name: 'Guided tour' }));

    const tour = await screen.findByRole('dialog');
    expect(within(tour).getByText('STEP 1 / 6')).toBeInTheDocument();
    expect(document.body.classList.contains('tour-active')).toBe(true);

    await user.click(within(tour).getByRole('button', { name: 'Next' }));
    expect(within(tour).getByText('STEP 2 / 6')).toBeInTheDocument();
  });

  it('starts the guided tour when another page links to /#tour, and drops the word from the address', async () => {
    // The Receipt page's and the generated pages' "Guided tour" button is a link
    // to the calculator with #tour: their header cannot run the tour itself.
    window.history.replaceState(null, '', '/#tour');
    await renderApp();

    const tour = await screen.findByRole('dialog');
    expect(within(tour).getByText('STEP 1 / 6')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  it('navigates to the other views', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(await screen.findByRole('group', { name: /Scatter plot/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Learn' }));
    expect(await screen.findByText(/Seven lessons/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Data & Alerts' }));
    expect(await screen.findByText(/Every number shows its work/)).toBeInTheDocument();
  });

  it('can be reached: the free-tier comparison is linked from the header, home page, footer, palette and Compare', async () => {
    // Shipped once with links only on the generated pages, so nobody arriving
    // at the calculator could find it. Owner review, 2026-10-06.
    const user = userEvent.setup();
    await renderApp();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Free Tiers' })).toHaveAttribute('href', '/free-tiers/');
    // The home page says it too, so a phone, where the nav scrolls, still shows it.
    expect(screen.getByRole('link', { name: 'See which LLMs have a free tier' })).toHaveAttribute(
      'href',
      '/free-tiers/',
    );
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Free Tiers' })).toHaveAttribute('href', '/free-tiers/');

    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const compare = await screen.findByRole('region', { name: /most expensive model costs/ });
    expect(within(compare).getByRole('link', { name: /which providers have a free tier/ })).toHaveAttribute(
      'href',
      '/free-tiers/',
    );

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByText(/Compare free tiers/)).toBeInTheDocument();
  });

  it('reports a failure to load prices instead of rendering empty numbers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    render(<App />);
    expect(await screen.findByText(/Pricing data could not be loaded/)).toBeInTheDocument();
  });

  it('offers a way to try again, and recovers when the second attempt succeeds', async () => {
    const user = userEvent.setup();
    let failing = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        failing
          ? new Response('nope', { status: 500 })
          : new Response(JSON.stringify(CATALOG), { status: 200 }),
      ),
    );
    render(<App />);
    await screen.findByText(/Pricing data could not be loaded/);
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText(/Know your AI API bill/)).toBeInTheDocument());
  });

  it('shows the saved prices with their date when live ones cannot be had, until they can', async () => {
    const user = userEvent.setup();
    savedCopy.load = async () => new Catalog(CATALOG);
    let failing = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        failing
          ? new Response('nope', { status: 500 })
          : new Response(JSON.stringify(CATALOG), { status: 200 }),
      ),
    );
    await renderApp();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(
      screen.getByText(/Showing prices from Aug 1\. Live prices could not be loaded\./),
    ).toBeInTheDocument();

    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/Showing prices from/)).not.toBeInTheDocument());
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });
});

const REUSE = 'Reuse the conversation so far?';
const SHARED = 'Does every conversation start with the same instructions?';

describe('honesty of the default estimate', () => {
  it('starts with caching off, so the headline carries no unrequested discount', async () => {
    await renderApp();
    expect(window.location.search).toMatch(/cache=0\.00/);
    for (const question of [REUSE, SHARED]) {
      const answer = screen.getByLabelText(question) as HTMLInputElement;
      expect(answer.checked).toBe(false);
      // ...and it is on the panel, not hidden inside a closed section.
      expect(answer.closest('details')).toBeNull();
    }
  });

  it('draws a bill whose parts add up to its total once cache writes are charged', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByLabelText(REUSE));
    const card = (await screen.findAllByRole('article')).find((el) =>
      within(el).queryByText('Claude Sonnet 5'),
    )!;
    const money = (text: string) => Number(/\$([\d,]+(?:\.\d+)?)/.exec(text)![1]!.replaceAll(',', ''));
    const legend = card.querySelector('.cost-card__legend')!.textContent!;
    const spans = [...card.querySelectorAll('.cost-card__legend span')].map((el) => el.textContent ?? '');
    const part = (label: string) => money(spans.find((text) => text.startsWith(label))!);
    const total = money(card.querySelector('.cost-card__total')!.textContent!);
    expect(legend).toMatch(/Cache writes/);
    // Each figure is rounded to the dollar, so allow a dollar per part.
    expect(Math.abs(part('Input') + part('Cache writes') + part('Output') - total)).toBeLessThanOrEqual(2);
    // The saving is a comparison, not a fourth charge: it is outside the bill's
    // own legend, in words that say what it is.
    expect(legend).not.toMatch(/Caching/);
    expect(card.querySelector('.cost-card__cache')).toHaveTextContent(
      /^Caching saves you \$[\d.,]+ a month, from \$[\d.,]+ without it$/,
    );
    // The saving is what the reader gets by subtracting the two printed bills.
    // $16,110 less $11,273 used to read $4,838.
    const [saved, uncached] = [
      ...card.querySelector('.cost-card__cache')!.textContent!.matchAll(/\$[\d.,]+/g),
    ].map(([text]) => money(text));
    expect(uncached! - total).toBe(saved);
  });

  it('lists the cache assumptions only once caching is switched on', async () => {
    const user = userEvent.setup();
    await renderApp();
    expect(screen.queryByText(/reads the conversation so far from the cache/)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(REUSE));
    expect(await screen.findByText(/reads the conversation so far from the cache/)).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toMatch(/cache=0\.71&reuse=history/));
    // DeepSeek in the fixture publishes no cached rate; the estimate says so
    // rather than inventing a discount for it.
    expect(screen.getByText(/publishes no cached-input rate/)).toBeInTheDocument();
  });

  it('always states what the prices do not cover', async () => {
    await renderApp();
    expect(screen.getByText(/Regional\/data-residency premiums/)).toBeInTheDocument();
  });

  it('warns when the scenario could not actually run', async () => {
    // DeepSeek's window in the fixture is 163,840 tokens; 30 turns of this
    // workload is far past it.
    window.history.replaceState(null, '', '/?m=deepseek-deepseek-v3.2&t=200&sys=200000&usr=200000');
    await renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent(/context window/);
  });

  it('renders a permitted-but-extreme URL instead of blanking the page', async () => {
    window.history.replaceState(
      null,
      '',
      '/?m=claude-sonnet-5&sys=200000&usr=200000&out=200000&t=200&cpd=100000000&mau=100000000',
    );
    await renderApp();
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    expect(screen.getByText(/Know your AI API bill/)).toBeInTheDocument();
  });
});

describe('sharing a pasted prompt', () => {
  it('puts the derived count in the URL and never the text', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getAllByRole('button', { name: 'Paste text' })[0]!);
    const textarea = screen.getByPlaceholderText(/Paste your actual system prompt/);
    await user.type(textarea, 'You are a helpful assistant.');

    await waitFor(() => {
      // The old behavior left sys=800 in the URL while the screen showed ~8
      // tokens, then told the user the link restored every input.
      expect(window.location.search).not.toMatch(/sys=800/);
      expect(window.location.search).toMatch(/px=system/);
    });
    expect(window.location.search).not.toMatch(/helpful/);
  });

  it('says so when a link restores counts that came from someone else’s prompt', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&sys=94&px=system');
    await renderApp();
    expect(screen.getByText(/Restored from a shared link/)).toBeInTheDocument();
  });
});

describe('what a link or a download carries', () => {
  it('says which models a link named that can no longer be shown', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5,gone-model-1');
    await renderApp();
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(
      screen.getByText(/This link included gone-model-1, which is not in our price list/),
    ).toBeInTheDocument();
  });

  it('says nothing about a link whose models are all here', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5');
    await renderApp();
    expect(screen.queryByText(/This link included/)).not.toBeInTheDocument();
  });

  it('downloads a file that names the workload it priced', async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => {
          blobs.push(blob);
          return 'blob:test';
        },
        revokeObjectURL: () => {},
      }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&t=7&cpd=1234');
    await renderApp();
    fireEvent.click(screen.getByRole('button', { name: /csv/i }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blobs[0]!);
    });
    expect(text).toContain('Claude Sonnet 5');
    expect(text).toContain('1234');
    expect(text).toMatch(/cpd=1234/);
    click.mockRestore();
  });
});

describe('the caching questions', () => {
  const sonnetTotal = async () =>
    (await screen.findByRole('article')).querySelector('.cost-card__total')!.textContent;

  it('keeps the bill of an old link until a question is answered', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&sys=800&usr=400&out=900&t=6&cache=0.5');
    await renderApp();
    const before = await sonnetTotal();
    expect(screen.getByText(/This link assumes 50% of input comes from the cache/)).toBeInTheDocument();
    expect(window.location.search).toMatch(/cache=0\.50/);

    // 6 turns of 800 + 400, plus 15 re-sent exchanges of 1,300: 26,700 tokens in,
    // of which the last request's 7,700 were each new once. 71% is read back.
    fireEvent.click(screen.getByLabelText(REUSE));
    expect(await screen.findByText(/^71% of input comes from the cache\.$/)).toBeInTheDocument();
    expect(screen.queryByText(/This link assumes/)).not.toBeInTheDocument();
    expect(await sonnetTotal()).not.toBe(before);

    fireEvent.click(screen.getByLabelText(SHARED));
    // The prompt is under this model's smallest cache entry, so it adds nothing.
    await waitFor(() => expect(window.location.search).toMatch(/reuse=both/));
  });

  it('warns that a shared prompt needs steady traffic', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&sys=4000&cpd=20&reuse=prompt');
    await renderApp();
    expect(await screen.findByText(/shared prompt often expires in between/)).toBeInTheDocument();
  });
});

describe('the assumptions line', () => {
  it('names what the bill assumes and opens the settings behind it', async () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&days=22&retry=0.05');
    await renderApp();
    const line = screen.getByText(/Assuming 5% of requests repeated · 22 days a month · answers right away/);
    fireEvent.click(line);
    const days = await screen.findByLabelText('Days used in a month', undefined, { timeout: 5000 });
    expect(days).toHaveValue('22');
    fireEvent.change(screen.getByLabelText(/How soon do you need/), { target: { value: '24' } });
    expect(await screen.findByText(/22 days a month · batch prices/)).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toMatch(/batch=1/));
  });
});

describe('pricing an agent run', () => {
  const sonnetCard = async () =>
    (await screen.findByText('Claude Sonnet 5', { selector: 'h3' })).closest('article')!;

  it('shows a run and a finished task, where the cost builds up, and keeps the chat for later', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&sys=1000&usr=300&out=200&t=4&cpd=100');
    await renderApp();
    const before = (await sonnetCard()).querySelector('.cost-card__total')!.textContent;

    await user.click(screen.getByRole('button', { name: 'Agent run' }));
    // Worked by hand in src/lib/engine/agent-run.test.ts at $2 and $10 a million.
    // The fixture's $3 and $15 are half as much again: $0.50028 x 1.5 a run.
    await waitFor(async () => expect(await sonnetCard()).toHaveTextContent('$4,503/mo'));
    expect(await sonnetCard()).toHaveTextContent('$0.750/run · $0.938/finished task');
    await waitFor(() => expect(window.location.search).toMatch(/&tool=1500&/));
    expect(await screen.findByText('Where the cost builds up')).toBeInTheDocument();
    expect(
      screen.getByText('Suggested limits for Claude Sonnet 5: 18 steps or $1.50 a run.'),
    ).toBeInTheDocument();

    // A search is billed by the call: 3 a run at $10 per 1,000, 200 runs, 30 days.
    const calls = await screen.findByLabelText('Paid tool calls per run');
    await user.clear(calls);
    await user.type(calls, '3');
    expect(await screen.findByText('Paid tools $180')).toBeInTheDocument();
    // They are in the chart too: 18 steps are 1.5 x $0.97614 of tokens, and at 3
    // calls in 12 steps they make 4.5 calls, $0.045.
    expect(screen.getByText('$1.51')).toBeInTheDocument();
    expect(
      screen.getByText('Suggested limits for Claude Sonnet 5: 18 steps or $2.00 a run.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chat' }));
    await waitFor(async () =>
      expect((await sonnetCard()).querySelector('.cost-card__total')!.textContent).toBe(before),
    );
    await waitFor(() => expect(window.location.search).not.toMatch(/tool=|ok=|calls=/));
    expect(screen.queryByText('Where the cost builds up')).not.toBeInTheDocument();
  });

  it('opens a shared agent run as one', async () => {
    window.history.replaceState(
      null,
      '',
      '/?m=claude-sonnet-5&sys=6000&usr=500&out=400&t=12&tool=1500&ok=0.8&retry=0.1&cpd=200',
    );
    await renderApp();
    expect(screen.getByRole('button', { name: 'Agent run' })).toHaveAttribute('aria-pressed', 'true');
    expect(await sonnetCard()).toHaveTextContent('$4,503/mo');
  });
});

describe('the budget brief', () => {
  // jsdom has the element but not the two methods that open and close it.
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  });

  it('gives a range, an alert level and a link to the estimate, and closes', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&sys=800&usr=400&out=900&t=6&cpd=1000');
    await renderApp();
    const open = await screen.findByRole('button', { name: 'Budget brief' });
    await user.click(open);
    // Worked by hand in src/lib/engine/range.test.ts at $2 and $10 a million;
    // the fixture's $3 and $15 are half as much again.
    const brief = await screen.findByRole('dialog', { name: 'AI budget brief: Claude Sonnet 5' });
    expect(brief).toHaveTextContent('Likely $4,833 a month. Plan for anything from $3,922 to $12,110.');
    expect(brief).toHaveTextContent('Set a spending alert at $6,500 a month.');
    expect(brief).toHaveTextContent('9 turns instead of 6 and nothing read from a cache');
    // Printed under the link, where a click cannot help.
    expect(brief).toHaveTextContent(/check or change it\.\s*https?:\/\/\S+m=claude-sonnet-5/);
    expect(within(brief).getByRole('link', { name: 'Open this estimate' })).toHaveAttribute(
      'href',
      expect.stringMatching(/estimate\/\?.*m=claude-sonnet-5/),
    );
    await user.click(within(brief).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Compare answers a buying question', () => {
  const rowNames = (table: HTMLElement) =>
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).queryByText(/^(Claude Sonnet 5|DeepSeek V3\.2)$/)?.textContent)
      .filter(Boolean);

  it('narrows the table by minimum context and says how to undo it', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const table = await screen.findByRole('table');
    expect(rowNames(table)).toHaveLength(2);

    await user.selectOptions(screen.getByLabelText('Minimum context'), '500000');
    expect(rowNames(table)).toEqual(['Claude Sonnet 5']);
    expect(screen.getByText(/1 of 2 models shown/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear search and context filter/ }));
    expect(rowNames(table)).toHaveLength(2);
  });

  it('searches by model or provider', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const table = await screen.findByRole('table');

    await user.type(screen.getByLabelText(/Search the table/), 'deepseek');
    expect(rowNames(table)).toEqual(['DeepSeek V3.2']);

    await user.clear(screen.getByLabelText(/Search the table/));
    await user.type(screen.getByLabelText(/Search the table/), 'zzz-no-such-model');
    expect(within(table).getByText(/No model matches that search/)).toBeInTheDocument();
  });

  it('ranks by what the workload on Estimate would cost', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const table = await screen.findByRole('table');

    // Highest first, then lowest first: the same two rows swap places.
    await user.click(within(table).getByRole('button', { name: /Your cost/ }));
    const ascending = rowNames(table);
    await user.click(within(table).getByRole('button', { name: /Your cost/ }));
    expect(rowNames(table)).toEqual([...ascending].reverse());
    // DeepSeek is far cheaper than Sonnet at the default workload.
    expect(ascending[0]).toBe('DeepSeek V3.2');
  });
});

describe('home page order', () => {
  /** True when `a` comes before `b` in the document. */
  const before = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  // They were above the calculator until December 2026, which put it more than a
  // screen down. The owner approved moving them under it, with their gist in the
  // hero's facts line.
  it('puts a worked answer first, then the calculator, then the evidence and the aside', async () => {
    await renderApp();
    const models = document.getElementById('panel-models')!;
    const evidence = screen.getByText('Where each price was read');
    const aside = screen.getByRole('heading', { name: 'The same numbers, where you work' });
    const headline = screen.getByRole('heading', { level: 1 });

    const example = screen.getByRole('region', { name: /^Same chatbot, two .*different bills$/ });

    expect(before(headline, example)).toBe(true);
    expect(before(example, models)).toBe(true);
    for (const lower of [evidence, aside]) expect(before(models, lower)).toBe(true);
  });

  it('keeps every block that was on the page', async () => {
    await renderApp();
    expect(
      screen.getByRole('heading', { level: 1, name: /^AI token cost calculator Know your AI API bill/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pick up to four models/)).toBeInTheDocument();
    expect(screen.getByText(/Which AI models should you try first\?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See which LLMs have a free tier' })).toBeInTheDocument();
    expect(screen.getByText('Where each price was read')).toBeInTheDocument();
    expect(screen.getByText(/models tracked/)).toBeInTheDocument();
    const aside = document.querySelector('.hero__aside') as HTMLElement;
    for (const item of [
      /iPhone & Android apps/,
      /PromptSpend It/,
      /MCP server/,
      /VS.Code extension/,
      /Open VSX/,
      /Pricing API/,
    ]) {
      expect(within(aside).getByText(item)).toBeInTheDocument();
    }
    // Beside "Estimate my cost" now, and outlined, so one button is the main one.
    const receipt = screen.getByRole('link', { name: "Price an AI chat you've already had" });
    expect(receipt).toHaveAttribute('href', expect.stringMatching(/receipt/));
    expect(receipt.closest('.hero__cta')).not.toBeNull();
    expect(receipt).not.toHaveClass('button--primary');
    expect(within(aside).getByRole('button', { name: /How to install each/ })).toBeInTheDocument();
  });

  it("makes estimating the hero's primary action, landing focus on step 1", async () => {
    const user = userEvent.setup();
    await renderApp();
    const copy = document.querySelector('.hero__copy') as HTMLElement;
    const cta = within(copy).getByRole('link', { name: 'Estimate my cost' });
    expect(cta).toHaveClass('button--primary');
    // The copy column's only filled button, so it reads as the main action.
    expect(copy.querySelectorAll('.button--primary')).toHaveLength(1);
    // A real anchor, so it still works if the script never runs.
    expect(cta).toHaveAttribute('href', '#panel-models');

    await user.click(cta);
    expect(screen.getByRole('heading', { level: 2, name: /1 · Models/ })).toHaveFocus();
    // The click is handled in script, so the address bar gains no hash.
    expect(window.location.hash).toBe('');
  });

  // The "First time here?" banner repeated these two offers, below everything it
  // introduced. Both are at the top now: an example in step 1, the tour in the header.
  it('gives a newcomer an example to start from and the tour, with no banner between them', async () => {
    const user = userEvent.setup();
    await renderApp();
    expect(screen.queryByText(/First time here\?/)).not.toBeInTheDocument();
    const step1 = document.getElementById('panel-models')!;
    expect(within(step1).getByRole('group', { name: /Start from an example/ })).toBeInTheDocument();
    await user.click(within(document.querySelector('header')!).getByRole('button', { name: 'Guided tour' }));
    expect(document.querySelector('.tour-card')).not.toBeNull();
  });

  it('takes the results straight to price alerts for the compared models', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: /Get price alerts for (this model|these models)/ }));
    const heading = await screen.findByRole('heading', { level: 2, name: 'Price alerts' });
    expect(heading).toHaveFocus();
  });

  it('has no app announcement box at the top of any view, and keeps the QR codes in the footer', async () => {
    const user = userEvent.setup();
    await renderApp();
    const checkViews = async () => {
      expect(screen.queryByText(/now on iPhone and Android/)).not.toBeInTheDocument();
      expect(document.querySelector('.launch')).toBeNull();
      const footer = document.querySelector('footer') as HTMLElement;
      expect(
        within(footer).getByRole('img', { name: /QR code: PromptSpend on the App Store/ }),
      ).toBeInTheDocument();
      expect(
        within(footer).getByRole('img', { name: /QR code: PromptSpend on Google Play/ }),
      ).toBeInTheDocument();
    };
    await checkViews();
    for (const view of ['Compare', 'Learn', 'Data & Alerts']) {
      await user.click(screen.getByRole('button', { name: view }));
      await checkViews();
    }
  });
});

describe('keyboard and screen-reader access', () => {
  it('makes every point on the value map focusable and operable', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Compare' }));

    // Previously: one circle per model, none of them reachable by anything but
    // a mouse, and no way at all to select a model with the keyboard here.
    const points = await screen.findAllByRole('button', { name: /per million tokens/ });
    expect(points.length).toBe(2);

    const point = points[0]!;
    const wasSelected = point.getAttribute('aria-pressed');
    // Focusing a point shows its tooltip, which is a state update.
    act(() => point.focus());
    expect(document.activeElement).toBe(point);

    await user.keyboard('{Enter}');
    await waitFor(() => expect(point.getAttribute('aria-pressed')).not.toBe(wasSelected));
  });

  it('lets the catalog table add a model without touching the chart', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Compare' }));

    const table = await screen.findByRole('table');
    const box = within(table).getByRole('checkbox', {
      name: /DeepSeek V3.2 in your estimate/,
    }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    await user.click(box);
    await waitFor(() => expect(box.checked).toBe(false));
  });

  it('returns focus to where it came from when the palette closes', async () => {
    const user = userEvent.setup();
    await renderApp();

    const opener = screen.getByRole('button', { name: /Search & commands/ });
    opener.focus();
    await user.click(opener);
    await screen.findByRole('dialog', { name: 'Command palette' });

    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('exposes help text as a control rather than a title attribute', async () => {
    const user = userEvent.setup();
    await renderApp();
    const help = screen.getByRole('button', { name: /What does .Models. mean/ });
    await user.click(help);
    expect(await screen.findByRole('note')).toHaveTextContent(/Compare before you build/);
  });
});

describe('claims the site makes about itself', () => {
  it('separates when prices changed from when sources were checked', async () => {
    await renderApp();
    expect(screen.getAllByText(/prices last changed/i).length).toBeGreaterThan(0);
  });

  /**
   * Push and email are built, but a build with no `VITE_ALERTS_API` — which is
   * what the test environment is, and what the site ships as until the API has
   * a domain — has nowhere to send a subscription. The rule being defended is
   * the same one as before the feature existed: never render a control that
   * cannot do what it appears to offer. What satisfies it has changed from
   * "say PLANNED" to "detect the missing origin and say so".
   */
  it('does not offer alert controls that cannot work', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Data & Alerts' }));

    expect(await screen.findByText(/Every number shows its work/)).toBeInTheDocument();
    expect(screen.getByText(/built but not switched on for this deployment/)).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Turn on push alerts/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Email address/)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  /**
   * The panel that reads the token lives in Data & Alerts. Landing on Estimate
   * meant an emailed "manage your preferences" link did visibly nothing.
   */
  it('opens Data & Alerts when an emailed preferences link is followed', async () => {
    window.history.replaceState(null, '', '/?alerts=token-abc');
    // Deliberately not renderApp(): that waits for the Estimate headline, and
    // the whole point is that this link does not land there.
    render(<App />);

    expect(await screen.findByText(/Every number shows its work/)).toBeInTheDocument();
    expect(screen.queryByText(/Know your AI API bill/)).not.toBeInTheDocument();
  });

  it('still offers the two options that need no infrastructure', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Data & Alerts' }));

    expect(await screen.findByText(/Commit feed/)).toBeInTheDocument();
    expect(screen.getByText(/Watch the repository/)).toBeInTheDocument();

    // The feed's primary action copies the address rather than opening it.
    // Opening an Atom feed in a browser shows raw XML — a page of rubbish, and
    // never what anyone wanted. It used to read "AVAILABLE NOW" and open in the
    // same tab, which is how it got clicked.
    expect(screen.getByRole('button', { name: /COPY FEED ADDRESS/ })).toBeInTheDocument();

    const raw = screen.getByRole('link', { name: /view raw XML/ });
    const repo = screen.getByRole('link', { name: /OPEN ON GITHUB/ });
    for (const link of [raw, repo]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toMatch(/noopener/);
    }
    expect(raw).toHaveAttribute('href', expect.stringContaining('.atom'));
    // The copy in the card points at readers, not at the link.
    expect(screen.getByText(/Paste this address into a feed reader/)).toBeInTheDocument();
  });

  it('describes the merge rule it actually uses for flagged rows', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: 'Data & Alerts' }));
    expect(await screen.findByText(/the cross-check raises a hand, it never overwrites/)).toBeInTheDocument();
  });
});
