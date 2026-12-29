import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { countTokens } from '@/lib/tokenize';
import pricing from '../../public/data/pricing.json';
import { LearnView } from './LearnView';

const catalog = new Catalog(pricing as unknown as PricingCatalog);
afterEach(() => vi.unstubAllGlobals());

it('shows the sample’s exact count without starting the tokenizer, and that count is right', async () => {
  const started = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        started();
      }
      addEventListener() {}
      postMessage() {}
    },
  );
  const { container } = render(<LearnView catalog={catalog} />);
  const box = screen.getByLabelText<HTMLTextAreaElement>('Sample text to tokenize');
  const first = container.querySelector('.token-cell')!;
  const { tokens } = await countTokens(box.value, catalog.get('gpt-5.4')!);
  expect(first.querySelector('.token-cell__count')).toHaveTextContent(new RegExp(`^${tokens}$`));
  expect(first).toHaveTextContent('Exact');

  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(started).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: `${box.value} More.` } });
  expect(first.querySelector('.token-cell__count')).toHaveTextContent('≈');
  await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(1));
}, 60_000);
