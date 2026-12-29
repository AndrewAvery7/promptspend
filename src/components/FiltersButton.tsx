/** Opens a list's filters, and says how many are on: one left on behind a
 *  closed button would make the list look short with nothing to say why. */
export function FiltersButton({
  open,
  controls,
  count,
  onToggle,
}: {
  open: boolean;
  /** The id of the block it opens. */
  controls: string;
  count: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="button picker__filters-button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2 4.5h12M4.5 8h7M6.5 11.5h3" />
      </svg>
      Filters
      {count > 0 && (
        <>
          {' '}
          <span className="picker__filters-count">
            {count} <span className="visually-hidden">on</span>
          </span>
        </>
      )}
    </button>
  );
}
