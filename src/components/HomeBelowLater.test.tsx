import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { appContainer, removeStaticShell } from '@/lib/static-shell';
import pricing from '../../public/data/pricing.json';
import { HomeBelowLater } from './HomeBelowLater';
import { HomeGuidesDrawn } from './HomeGuidesDrawn';

const catalog = new Catalog(pricing as unknown as PricingCatalog);

afterEach(() => vi.unstubAllGlobals());

it('keeps the drawn blocks, buttons working, until someone nears them', async () => {
  let near = (_: unknown[]) => {};
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(run: (entries: unknown[]) => void) {
        near = run;
      }
      observe() {}
      disconnect() {}
    },
  );
  const root = document.createElement('div');
  root.innerHTML =
    '<div class="home-shell"><div class="home-below"><p>Drawn by the build</p><button>How to install each</button></div></div>';
  document.body.append(root);
  const { container } = appContainer(root);
  const onOpenData = vi.fn();
  render(<HomeBelowLater base="/" catalog={catalog} onOpenData={onOpenData} />, { container });
  removeStaticShell();

  expect(screen.getByText('Drawn by the build')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'How to install each' }));
  expect(onOpenData).toHaveBeenCalledOnce();

  act(() => near([{ isIntersecting: true }]));
  expect(await screen.findByText('Where each price was read')).toBeInTheDocument();
  expect(screen.queryByText('Drawn by the build')).toBeNull();
});

it('keeps every list of guides the build drew, and draws its own where there is none', async () => {
  const root = document.createElement('div');
  root.innerHTML =
    '<div class="home-shell"><section class="home-guides"><a href="/new/">New model</a></section><section class="home-guides"><a href="/tools/">Tools</a></section></div>';
  document.body.append(root);
  const { container } = appContainer(root);
  const view = render(<HomeGuidesDrawn />, { container });
  removeStaticShell();
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/new/', '/tools/']);
  view.unmount();

  const bare = document.createElement('div');
  bare.innerHTML = '<div class="home-shell"></div>';
  appContainer(bare);
  render(<HomeGuidesDrawn />);
  expect(await screen.findByRole('heading', { name: 'Free tools and price lists' })).toBeInTheDocument();
});
