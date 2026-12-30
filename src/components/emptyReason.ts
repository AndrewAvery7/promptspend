import { countryName } from './Flag';

/**
 * How a filtered-to-nothing list should explain itself.
 *
 * Three filters can empty a picker — a search, a country, or both — and "No
 * models match" is only true of the first. A reader who has forgotten a country
 * chip is pressed two panels up needs to be told which control is hiding the
 * rows, otherwise the catalog simply looks short.
 */
export function emptyReason(search: string, countries: string[]): string {
  const where = countries.map(countryName).join(' or ');
  if (search.trim() && countries.length > 0) {
    return `No model from ${where} matches “${search.trim()}”.`;
  }
  if (countries.length > 0) return `No models from ${where}.`;
  if (search.trim()) return `No models match “${search.trim()}”.`;
  return 'No models to show.';
}
