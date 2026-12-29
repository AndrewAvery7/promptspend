import { useEffect, useRef } from 'react';

export interface TourStep {
  title: string;
  body: string;
  /** id of the element to highlight and scroll into view. */
  target: string;
}

/** One short sentence each, so the card stays small on a phone, and true at every width. */
export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Choose your models',
    body: 'Pick up to four. Each one gets its own cost card in the results.',
    target: 'panel-models',
  },
  {
    title: 'Rough sizes, or your real prompt',
    body: 'Drag the sliders, or choose “Paste text” and drop in your own prompt.',
    target: 'panel-workload',
  },
  {
    title: 'Watch the length of the answer',
    body: 'On most models, a token written costs three to six times a token read.',
    target: 'panel-workload',
  },
  {
    title: 'Long chats cost more',
    body: 'Every turn sends the history again, so the cost climbs faster than the turns.',
    target: 'panel-workload',
  },
  {
    title: 'Set your real traffic',
    body: 'Small amounts multiply. Each card shows what they come to over 12 months.',
    target: 'panel-scale',
  },
  {
    title: 'Compare the results',
    body: 'The green card is the cheapest. The note under the cards says what switching saves.',
    target: 'panel-results',
  },
];

interface GuidedTourProps {
  step: number;
  onStep: (step: number) => void;
  onFinish: () => void;
}

/**
 * A floating step card. It stays fixed at the bottom of the viewport so it is
 * always readable while the step's target panel is scrolled into view.
 *
 * A dialog that leaves the page usable: each step moves the keyboard to its
 * heading, which is also how a screen reader gets to hear it, and every step
 * has a way out that is not the Escape key, which a phone does not have.
 */
export function GuidedTour({ step, onStep, onFinish }: GuidedTourProps) {
  const current = TOUR_STEPS[step];
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.body.classList.add('tour-active');
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      document.body.classList.remove('tour-active');
      document.querySelectorAll('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
      returnFocus(opener);
    };
  }, []);

  useEffect(() => {
    document.querySelectorAll('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
    if (!current) return;
    titleRef.current?.focus({ preventScroll: true });
    const target = document.getElementById(current.target);
    if (!target) return;
    target.classList.add('tour-highlight');
    // `prefers-reduced-motion` has to be honored in JavaScript too: a CSS rule
    // cannot reach a smooth scroll requested from script, and a full-page glide
    // is exactly the motion the setting exists to prevent.
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  }, [current]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onFinish();
        return;
      }
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      // Arrow keys belong to whatever has focus. Sliders, number inputs and
      // text fields all use them, and stealing those made the tour actively
      // hostile to the panel it was pointing at.
      const active = document.activeElement;
      const insideCard = cardRef.current?.contains(active) ?? false;
      const onAControl =
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
      if (onAControl && !insideCard) return;

      if (event.key === 'ArrowRight') onStep(Math.min(step + 1, TOUR_STEPS.length - 1));
      else onStep(Math.max(step - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step, onStep, onFinish]);

  if (!current) return null;
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <div className="tour-card" role="dialog" aria-labelledby="tour-title" ref={cardRef}>
      <div className="tour-card__top">
        <span className="tour-card__step">
          STEP {step + 1} / {TOUR_STEPS.length}
        </span>
        <button type="button" className="tour-card__skip" onClick={onFinish}>
          {isLast ? 'Close tour' : 'Skip tour'}
        </button>
      </div>
      <h2
        className="tour-card__title"
        id="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        ref={titleRef}
      >
        {current.title}
      </h2>
      <p id="tour-text">{current.body}</p>
      <div className="tour-card__nav">
        {step > 0 && (
          <button type="button" className="button" onClick={() => onStep(step - 1)}>
            Back
          </button>
        )}
        <button
          type="button"
          className="button button--primary"
          onClick={() => (isLast ? onFinish() : onStep(step + 1))}
        >
          {isLast ? 'Finish' : 'Next'}
        </button>
      </div>
    </div>
  );
}

/** Back to what started the tour, or, when that has gone, to the header's own way into it. */
function returnFocus(opener: HTMLElement | null) {
  const shown = (element: HTMLElement | null | undefined) =>
    element?.isConnected && element !== document.body && element.getClientRects().length > 0;
  const start = [opener, ...document.querySelectorAll<HTMLElement>('button.tour-toggle, .menu-button')].find(
    shown,
  );
  (start ?? opener)?.focus?.();
}
