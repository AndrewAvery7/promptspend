import type { ComponentProps } from 'react';
import { CountryFilter } from './CountryFilter';
import { SpecializedFilter } from './SpecializedFilter';

/** What the model picker's Filters button opens. */
export function ModelFilters({
  country,
  specialized,
}: {
  country: ComponentProps<typeof CountryFilter>;
  specialized: ComponentProps<typeof SpecializedFilter>;
}) {
  return (
    <>
      <CountryFilter {...country} />
      <SpecializedFilter {...specialized} />
    </>
  );
}
