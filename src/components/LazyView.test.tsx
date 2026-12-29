import { lazy } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { LazyView } from './LazyView';

afterEach(() => vi.restoreAllMocks());

it('says the view is loading, then shows it, and only then reports it shown', async () => {
  let arrive!: (module: { default: () => React.JSX.Element }) => void;
  const View = lazy(() => new Promise<{ default: () => React.JSX.Element }>((resolve) => (arrive = resolve)));
  const onShown = vi.fn();
  render(
    <LazyView onShown={onShown}>
      <View />
    </LazyView>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(onShown).not.toHaveBeenCalled();
  arrive({ default: () => <p>The view</p> });
  expect(await screen.findByText('The view')).toBeInTheDocument();
  // The effect runs just after the text is on the page, not in the same tick.
  await waitFor(() => expect(onShown).toHaveBeenCalledTimes(1));
});

it('offers a reload when the view’s code cannot be fetched', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const View = lazy(() =>
    Promise.reject(new TypeError('Failed to fetch dynamically imported module: /x.js')),
  );
  render(
    <LazyView onShown={() => {}}>
      <View />
    </LazyView>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Your estimate is kept');
  expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
});
