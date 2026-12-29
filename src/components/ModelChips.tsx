import { type MouseEvent, type RefObject } from 'react';
import type { Model } from '@/lib/pricing/types';

/** The chosen models, each with its own way out. Used where they are chosen: Estimate and Compare. */
export function ModelChips({
  models,
  onRemove,
  fallbackFocus,
}: {
  models: readonly Model[];
  onRemove: (id: string) => void;
  /** Takes the focus when the last chip goes. */
  fallbackFocus: RefObject<HTMLElement | null>;
}) {
  // The button pressed is about to disappear, so focus moves to the nearest
  // chip left, or to the count, instead of falling back to the top of the page.
  const remove = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    const item = event.currentTarget.parentElement;
    const next = item?.nextElementSibling ?? item?.previousElementSibling;
    (next?.querySelector('button') ?? fallbackFocus.current)?.focus();
    onRemove(id);
  };
  if (models.length === 0) return null;
  // `role="list"` because `list-style: none` strips list semantics in Safari.
  return (
    <ul className="tray__chips" role="list" aria-label="Models being compared">
      {models.map((model) => (
        <li key={model.id}>
          <button type="button" className="chip" onClick={(event) => remove(event, model.id)}>
            <span className="visually-hidden">Remove</span>{' '}
            <span className="chip__name">{model.displayName}</span>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}
