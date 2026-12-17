import type { Catalog } from '@/lib/pricing/catalog';
import { isSpecialized } from '@/lib/pricing/specialty';

interface SpecializedFilterProps {
  catalog: Catalog;
  checked: boolean;
  onChange: (show: boolean) => void;
  /** A search finds specialized models whether or not they are shown, so say so. */
  searching?: boolean;
  /** Count only rows that are in the list this filter governs. */
  among?: readonly { specialty?: string }[];
}

/**
 * Show or hide the specialized models (OpenAI's healthcare, legal, life
 * sciences and cybersecurity models). Listed by default, each with its group
 * badge (owner decision 2026-12-17); hiding them leaves the general-purpose
 * models a person can usually call without asking anyone first. Not shown at
 * all when the catalog has none, so it never offers to hide nothing.
 */
export function SpecializedFilter({ catalog, checked, onChange, searching, among }: SpecializedFilterProps) {
  const count = (among ?? catalog.selectableModels).filter(isSpecialized).length;
  if (count === 0) return null;
  return (
    <label className="check-inline specialized-filter">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      Show specialized models (healthcare, legal, life sciences, cybersecurity)
      {!checked && ` (${count} hidden${searching ? ', a search still finds them' : ''})`}
    </label>
  );
}
