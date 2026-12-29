import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReviewBadge } from './Disclosure';

describe('the badge on a questioned price', () => {
  it('says CHECK, and shows its words in what a screen reader hears', () => {
    render(<ReviewBadge note="sources disagree" />);
    const button = screen.getByRole('button', { name: /^CHECK: / });
    expect(button).toHaveTextContent('CHECK');
  });

  it('can say instead that a change is waiting for confirmation', () => {
    const label = 'Change reported Dec 29, awaiting confirmation: $5 in / $15 out';
    render(<ReviewBadge note="one feed only" label={label} />);
    const button = screen.getByRole('button', { name: `${label}: why this price is flagged` });
    expect(button).toHaveTextContent(label);
    expect(button).toHaveClass('badge--sentence');
  });
});
