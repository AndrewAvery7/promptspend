import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HomeGuides } from './HomeGuides';

describe('HomeGuides', () => {
  it('links the free-API comparison under the site’s base path', () => {
    render(<HomeGuides base="/promptspend/" />);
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
  });
});
