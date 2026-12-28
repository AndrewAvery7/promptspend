import { afterEach, describe, expect, it, vi } from 'vitest';
import { EARLY_CLICKS_SCRIPT, replayEarlyClick } from './early-clicks';

/** Run the script as the page does, over a pre-drawn header. */
function preDrawn() {
  document.body.innerHTML =
    '<div class="header"><button>Estimate</button><button><span>Compare</span></button></div><a href="#x">Link</a>';
  new Function(EARLY_CLICKS_SCRIPT)();
}

/** Swap in the live header, returning a spy per button. */
function goLive() {
  document.body.innerHTML = '<div class="header"><button>Estimate</button><button>Compare</button></div>';
  return [...document.querySelectorAll('button')].map((button) => {
    const spy = vi.fn();
    button.addEventListener('click', spy);
    return spy;
  });
}

afterEach(() => {
  window.psEarlyClick?.stop();
  delete window.psEarlyClick;
  document.body.innerHTML = '';
});

describe('a click made before the page is live', () => {
  it('is repeated on the same button, once', () => {
    preDrawn();
    document.querySelector<HTMLElement>('span')!.click();
    const [estimate, compare] = goLive();
    replayEarlyClick();
    replayEarlyClick();
    expect(compare).toHaveBeenCalledTimes(1);
    expect(estimate).not.toHaveBeenCalled();
  });

  it('is the last one, when there were several', () => {
    preDrawn();
    const buttons = document.querySelectorAll('button');
    buttons[1]!.click();
    buttons[0]!.click();
    const [estimate, compare] = goLive();
    replayEarlyClick();
    expect(estimate).toHaveBeenCalledTimes(1);
    expect(compare).not.toHaveBeenCalled();
  });

  it('does nothing when nothing was clicked, or the script never ran', () => {
    preDrawn();
    const spies = goLive();
    replayEarlyClick();
    replayEarlyClick();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
