import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberBox } from './NumberBox';

/** The box, the number it feeds, and something else that can change it. */
function Harness({ start = 1500, min = 1, max = 100_000 }: { start?: number; min?: number; max?: number }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <NumberBox id="users" label="Users" value={value} min={min} max={max} whole onChange={setValue} />
      <output data-testid="priced">{value}</output>
      <button type="button" onClick={() => setValue(77)}>
        Use an example
      </button>
    </>
  );
}

const box = () => screen.getByLabelText<HTMLInputElement>('Users');
const priced = () => screen.getByTestId('priced').textContent;

describe('NumberBox', () => {
  it('lets the box be cleared with Backspace and takes 5000 as 5000', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await user.keyboard('{Backspace>10/}');
    expect(box().value).toBe('');
    await user.keyboard('5000');
    expect(box().value).toBe('5000');
    expect(priced()).toBe('5000');
    await user.tab();
    expect(box().value).toBe('5,000');
    expect(screen.queryByText(/Costs/)).not.toBeInTheDocument();
  });

  it('puts the old number back when left empty, and says so', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(box());
    // Not the last digit left while deleting, which would be a number nobody chose.
    expect(priced()).toBe('1500');
    await user.tab();
    expect(box().value).toBe('1,500');
    expect(screen.getByText('Enter at least 1. Costs still use 1,500.')).toBeInTheDocument();
  });

  it('says when an amount is over the limit, as it is typed', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(box());
    await user.type(box(), '200000');
    expect(priced()).toBe('100000');
    expect(screen.getByText('The most this takes is 100,000. Costs use 100,000.')).toBeInTheDocument();
    expect(box()).toHaveAccessibleDescription(/most this takes/);
    await user.tab();
    expect(box().value).toBe('100,000');
    expect(screen.getByText(/The most this takes/)).toBeInTheDocument();
  });

  it('prices the old number, not half of one, when the text cannot be read', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(box());
    await user.type(box(), '12 users');
    expect(priced()).toBe('1500');
    await user.tab();
    expect(screen.getByText('Enter a number. Costs still use 1,500.')).toBeInTheDocument();
  });

  it('gives way when something else changes the number', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(box());
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Use an example' }));
    expect(box().value).toBe('77');
    expect(screen.queryByText(/Costs still use/)).not.toBeInTheDocument();
  });

  it('steps with the arrow keys and stops at its limits', async () => {
    const user = userEvent.setup();
    render(<Harness start={2} />);
    await user.click(box());
    await user.keyboard('{ArrowUp}');
    expect(priced()).toBe('3');
    await user.keyboard('{ArrowDown>5/}');
    expect(priced()).toBe('1');
  });
});
