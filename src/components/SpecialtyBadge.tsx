import type { Model } from '@/lib/pricing/types';
import { specialtyInfo } from '@/lib/pricing/specialty';

/**
 * The group badge on a specialized model (healthcare, legal, life sciences,
 * cybersecurity), wherever the model is listed. Its own hue per group, so the
 * badge never reads as a price or status signal, and a title that says why it
 * is there: these models are sold for one field, often to approved
 * organizations only, and are never offered as a swap for a general model.
 */
export function SpecialtyBadge({ model }: { model: Pick<Model, 'specialty'> }) {
  const info = specialtyInfo(model);
  if (!info) return null;
  return (
    <span
      className="badge badge--specialty"
      data-specialty={info.id}
      title={`Specialized model: ${info.description}`}
    >
      {info.label.toUpperCase()}
    </span>
  );
}
