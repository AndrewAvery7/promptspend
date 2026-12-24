import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HomeGuides } from './HomeGuides';

describe('HomeGuides', () => {
  it('links the free-API comparison under the site’s base path', () => {
    render(<HomeGuides base="/promptspend/" newest={null} />);
    expect(screen.getByRole('link', { name: 'Free LLM API comparison' })).toHaveAttribute(
      'href',
      '/promptspend/free-tiers/',
    );
    expect(screen.getByRole('link', { name: 'AI token counter' })).toHaveAttribute(
      'href',
      '/promptspend/token-counter/',
    );
    expect(screen.getByRole('link', { name: 'Claude token cost calculator' })).toHaveAttribute(
      'href',
      '/promptspend/claude-token-cost-calculator/',
    );
    expect(screen.queryByRole('heading', { name: 'Newest AI model prices' })).not.toBeInTheDocument();
  });

  it('links each new model’s price page and its main comparison', () => {
    render(
      <HomeGuides
        base="/promptspend/"
        newest={[
          {
            path: '/models/grok-5/',
            name: 'Grok 5',
            input: 2.5,
            output: 10,
            added: '2026-12-22',
            comparison: { path: '/compare/gpt-5-vs-grok-5/', label: 'GPT-5 vs Grok 5' },
          },
          { path: '/models/solo/', name: 'Solo', input: 0.1, output: 0.4, added: '2026-12-01' },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Grok 5 pricing' })).toHaveAttribute(
      'href',
      '/promptspend/models/grok-5/',
    );
    expect(screen.getByRole('link', { name: 'GPT-5 vs Grok 5' })).toHaveAttribute(
      'href',
      '/promptspend/compare/gpt-5-vs-grok-5/',
    );
    expect(screen.getByText(/\$2\.5 in, \$10 out per 1M tokens\. Added Dec 22\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Solo pricing' })).toBeInTheDocument();
  });
});
