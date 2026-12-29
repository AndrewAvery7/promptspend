import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Header, type HeaderProps } from './Header';

const props: HeaderProps = {
  base: '/',
  view: 'estimate',
  onView: vi.fn(),
  pricesChangedOn: '2026-12-01',
  sourcesCheckedOn: '2026-12-28',
  degraded: false,
  tourActive: false,
  tourPulse: false,
  onTour: vi.fn(),
  onCommandPalette: vi.fn(),
  theme: 'light',
  accent: 'cobalt',
  canvas: 'cool',
  onTheme: vi.fn(),
  onAccent: vi.fn(),
  onCanvas: vi.fn(),
};

function Page(overrides: Partial<HeaderProps>) {
  return (
    <>
      <Header {...props} {...overrides} />
      <main>
        <button type="button">Behind the menu</button>
      </main>
    </>
  );
}

afterEach(() => vi.clearAllMocks());

describe('the phone menu', () => {
  it('lists every page and setting the phone header leaves out', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole('button', { name: 'Menu' }));

    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    expect([...menu.children].map((item) => item.textContent)).toEqual([
      'Estimate',
      'Compare',
      'Free Tiers',
      'PromptSpend It',
      'Articles',
      'Learn',
      'Data & Alerts',
      'Get the app',
    ]);
    expect(within(menu).getByRole('button', { name: 'Estimate' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('switch', { name: 'Dark mode' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Prices checked Dec 28, 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Colors' }));
    expect(screen.getByRole('button', { name: 'Emerald accent' })).toBeInTheDocument();
  });

  it('keeps Tab out of the page behind it, and closes on Escape with focus back on the button', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    await user.click(toggle);
    await screen.findByRole('navigation', { name: 'Menu' });
    const main = document.querySelector('main') as HTMLElement;
    expect(main.inert).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
    expect(main.inert).toBe(false);
    expect(document.documentElement).not.toHaveClass('menu-open');
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes and moves when a view is chosen', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    await user.click(within(menu).getByRole('button', { name: 'Compare' }));
    expect(props.onView).toHaveBeenCalledWith('compare');
    expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
  });
});
