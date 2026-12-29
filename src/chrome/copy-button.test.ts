import { afterEach, describe, expect, it, vi } from 'vitest';
import { setUpCopyButtons } from './copy-button';

const page = (): HTMLButtonElement => {
  document.body.innerHTML =
    '<code id="cite">Cite &amp; link</code><button data-copy="cite" hidden>Copy</button>';
  return document.querySelector('button')!;
};

afterEach(() => vi.useRealTimers());

describe('the copy button', () => {
  it('appears, copies the text beside it and says so for two seconds', async () => {
    vi.useFakeTimers();
    const button = page();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setUpCopyButtons(document, { writeText });
    expect(button.hidden).toBe(false);
    button.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith('Cite & link');
    expect(button.textContent).toBe('Copied');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(button.textContent).toBe('Copy');
  });

  it('says what to do when the browser refuses', async () => {
    const button = page();
    setUpCopyButtons(document, { writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    button.click();
    await vi.waitFor(() => expect(button.textContent).toBe('Select the text to copy it'));
  });

  it('stays hidden where the clipboard is not available', () => {
    const button = page();
    setUpCopyButtons(document, undefined);
    expect(button.hidden).toBe(true);
  });
});
