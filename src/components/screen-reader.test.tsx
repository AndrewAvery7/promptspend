import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announce } from '@/lib/announce';
import { compareModels } from '@/lib/engine/cost';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { scenarioScale } from '@/lib/select/default-models';
import { DEFAULT_SCENARIO } from '@/lib/url/scenario';
import { CommandPalette } from './CommandPalette';
import { GuidedTour } from './GuidedTour';
import { LiveStatus, resultSentence } from './LiveStatus';
import { Ticker } from './Ticker';

/**
 * What a keyboard or a screen reader is told (accessibility review, 2026-12-28).
 * jsdom draws nothing, so what a browser has to show, where focus lands and how
 * many Tabs a trip takes, is in `tests/e2e/keyboard.spec.ts`.
 */
const catalog = new Catalog(JSON.parse(readFileSync('public/data/pricing.json', 'utf8')) as PricingCatalog);

describe('the status line', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const rowsFor = (conversationsPerDay: number) =>
    compareModels(
      catalog.selectableModels.slice(0, 2),
      { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 },
      scenarioScale({ ...DEFAULT_SCENARIO, conversationsPerDay }),
    );

  it('says the new cost once, after the change has settled', () => {
    const { rerender } = render(<LiveStatus rows={rowsFor(100)} />);
    const line = screen.getByRole('status');
    act(() => vi.advanceTimersByTime(5000));
    expect(line).toBeEmptyDOMElement();

    // A slider being dragged: nothing until it stops.
    for (const perDay of [200, 300, 400]) {
      rerender(<LiveStatus rows={rowsFor(perDay)} />);
      act(() => vi.advanceTimersByTime(300));
      expect(line).toBeEmptyDOMElement();
    }
    act(() => vi.advanceTimersByTime(1000));
    expect(line).toHaveTextContent(resultSentence(rowsFor(400)));
    expect(line).toHaveTextContent(/^Cheapest: .+, \$[\d.,]+ a month\. 2 models compared\.$/);
  });

  it('carries every other message, and says the same one twice when asked twice', () => {
    render(<LiveStatus rows={[]} />);
    act(() => announce('You can compare up to four.'));
    const first = screen.getByRole('status').textContent;
    act(() => announce('You can compare up to four.'));
    expect(screen.getByRole('status')).toHaveTextContent('You can compare up to four.');
    expect(screen.getByRole('status').textContent).not.toBe(first);
  });
});

describe('search', () => {
  const appearance = {
    theme: 'light',
    accent: 'cobalt',
    canvas: 'cool',
    setTheme: vi.fn(),
    setAccent: vi.fn(),
    setCanvas: vi.fn(),
  } as unknown as Parameters<typeof CommandPalette>[0]['appearance'];

  it('names the row Enter will open, and adds a model with Ctrl Enter', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(
      <CommandPalette
        base="/"
        catalog={catalog}
        appearance={appearance}
        onView={vi.fn()}
        onTour={vi.fn()}
        onAdd={onAdd}
        onClose={vi.fn()}
      />,
    );
    const box = screen.getByRole('combobox', { name: 'Search models and commands' });
    expect(box).toHaveFocus();
    await user.type(box, 'claude');

    const chosen = () => screen.getByRole('option', { selected: true });
    expect(box).toHaveAttribute('aria-activedescendant', chosen().id);
    expect(chosen()).toHaveTextContent(/Claude .+Anthropic.+\$/);
    const first = chosen().id;
    await user.keyboard('{ArrowDown}');
    expect(chosen().id).not.toBe(first);
    expect(box).toHaveAttribute('aria-activedescendant', chosen().id);
    expect(box).toHaveFocus();

    const id = chosen().id.replace(/^cmdk-/, '');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(id).toContain(onAdd.mock.calls[0]![0] as string);
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    render(
      <CommandPalette
        base="/"
        catalog={catalog}
        appearance={appearance}
        onView={vi.fn()}
        onTour={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.type(screen.getByRole('combobox'), 'zzzz');
    expect(await screen.findByText('No matches', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });
});

describe('the guided tour', () => {
  function Tour() {
    const [step, setStep] = useState<number | null>(null);
    return (
      <>
        <button onClick={() => setStep(0)}>Start</button>
        {step !== null && <GuidedTour step={step} onStep={setStep} onFinish={() => setStep(null)} />}
      </>
    );
  }

  it('moves the keyboard to each step, and every step can be left without a keyboard', async () => {
    const user = userEvent.setup();
    render(<Tour />);
    await user.click(screen.getByRole('button', { name: 'Start' }));
    const card = within(screen.getByRole('dialog', { name: 'Choose your models' }));
    expect(card.getByRole('heading')).toHaveFocus();
    expect(card.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    await user.click(card.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Rough sizes, or your real prompt' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('the price ticker', () => {
  afterEach(() => localStorage.clear());

  it('can be stopped, and stays stopped on the next page', () => {
    const { unmount } = render(<Ticker catalog={catalog} />);
    const strip = screen.getByRole('region', { name: 'Recent pricing highlights' });
    fireEvent.click(screen.getByRole('button', { name: 'Pause the price ticker' }));
    expect(strip).toHaveClass('ticker--paused');
    // Stopped, it is scrolled by hand, so the keyboard has to reach it.
    expect(strip.querySelector('.ticker__track')).toHaveAttribute('tabindex', '0');
    unmount();

    render(<Ticker catalog={catalog} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play the price ticker' }));
    expect(screen.getByRole('region', { name: 'Recent pricing highlights' })).not.toHaveClass(
      'ticker--paused',
    );
    expect(localStorage.getItem('ps.ticker')).toBeNull();
  });
});
