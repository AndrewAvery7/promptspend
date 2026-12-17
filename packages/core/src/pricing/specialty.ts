/**
 * Specialized models: versions of a model that a vendor sells for one field
 * (healthcare, law, life-sciences research, security work) rather than as a
 * general-purpose model.
 *
 * OpenAI lists four such groups under "Specialized models" on its pricing page
 * (owner decision 2026-12-17: all four are listed, each clearly labeled).
 * They are real, priced API models, so they belong in a price catalog, but they
 * are not a like-for-like alternative to a general model: some need an approval
 * from the vendor before an organization can call them, and all of them are
 * tuned or configured for one field. So every surface labels them, and nothing
 * ever offers one as a cheaper swap for a general model, or the other way round.
 *
 * Everything said about a group lives here, once, as data: its label, its
 * one-line description and its access note. Surfaces read this table instead
 * of writing the words themselves.
 *
 * Compatibility: `specialty`, `basedOn`, `access`, `limitsEstimated` and
 * `limitsNote` are optional fields that installed app and extension builds do
 * not know. Their validator never rejects fields it does not know, so those
 * builds ignore them (each specialized model also carries its group in its
 * `displayName`, so they still read correctly there). For the same reason the
 * app-side code below never rejects a group it does not know: a group added
 * later reads as a generic "Specialized" model, not as an invalid catalog.
 * The strict check (known group, `basedOn` names a real model) runs only in
 * the publishing pipeline: `validateSpecialties`.
 */
import type { Model, PricingCatalog } from './types';

export type Specialty = 'healthcare' | 'legal' | 'life-sciences' | 'cybersecurity';

export interface SpecialtyInfo {
  id: Specialty;
  /** Badge text: "Healthcare". */
  label: string;
  /** What the group is, in one sentence, for a model with no `basedOn` twin. */
  description: string;
  /** Who can use it. Copied onto each model as `access` by the sync. */
  access: string;
  /** The page the access note was read from. */
  accessSource: string;
}

export const SPECIALTIES: Readonly<Record<Specialty, SpecialtyInfo>> = {
  healthcare: {
    id: 'healthcare',
    label: 'Healthcare',
    description: 'A healthcare configuration that OpenAI sells under its Specialized models.',
    access: 'Sold by OpenAI under Specialized models. Check with OpenAI whether your account can use it.',
    accessSource: 'https://developers.openai.com/api/docs/pricing#specialized-models',
  },
  legal: {
    id: 'legal',
    label: 'Legal',
    description: 'A legal configuration that OpenAI sells under its Specialized models.',
    access: 'Sold by OpenAI under Specialized models. Check with OpenAI whether your account can use it.',
    accessSource: 'https://developers.openai.com/api/docs/pricing#specialized-models',
  },
  'life-sciences': {
    id: 'life-sciences',
    label: 'Life Sciences',
    description: 'A life-sciences research model (GPT-Rosalind) that OpenAI sells under Trusted Access.',
    access:
      "API use needs OpenAI's GPT-Rosalind approval for your organization (Trusted Access), for internal research only.",
    accessSource: 'https://help.openai.com/en/articles/20001193-gpt-rosalind-for-life-sciences-research',
  },
  cybersecurity: {
    id: 'cybersecurity',
    label: 'Cybersecurity',
    description: 'A security research model (Daybreak) that OpenAI sells under Trusted Access.',
    access: "Needs OpenAI's Daybreak Red approval for your organization.",
    accessSource: 'https://developers.openai.com/api/docs/models/gpt-6-cyber',
  },
};

export const SPECIALTY_IDS = Object.keys(SPECIALTIES) as Specialty[];

/** Where the groups and their prices are listed. */
export const SPECIALIZED_PRICING_URL = 'https://developers.openai.com/api/docs/pricing#specialized-models';

export function isSpecialty(value: unknown): value is Specialty {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SPECIALTIES, value);
}

/** True for any model tagged with a group, known to this build or not. */
export function isSpecialized(model: Pick<Model, 'specialty'>): boolean {
  return typeof model.specialty === 'string' && model.specialty.length > 0;
}

/** What to show for a model's group. A group this build does not know reads as
 *  a generic specialized model rather than failing. Undefined for a general model. */
export function specialtyInfo(model: Pick<Model, 'specialty'>): SpecialtyInfo | undefined {
  if (!isSpecialized(model)) return undefined;
  if (isSpecialty(model.specialty)) return SPECIALTIES[model.specialty];
  return {
    id: model.specialty as Specialty,
    label: 'Specialized',
    description: 'A model the vendor sells for one field rather than for general use.',
    access: 'Check with the vendor whether your account can use it.',
    accessSource: SPECIALIZED_PRICING_URL,
  };
}

/**
 * May `candidate` be offered as an alternative to `target`? Only within the
 * same group: a general model is never a swap for a specialized one, nor a
 * specialized one for a general model, nor one group for another.
 */
export function sameSpecialty(
  target: Pick<Model, 'specialty'>,
  candidate: Pick<Model, 'specialty'>,
): boolean {
  return (target.specialty ?? '') === (candidate.specialty ?? '');
}

/**
 * The group an OpenAI id belongs to, read from the id itself, so a new
 * specialized model the feed carries is labeled the morning it arrives:
 * `-healthcare` and `-law` are configurations of the model the rest of the id
 * names (`basedOn`); `rosalind` is life sciences; `-cyber` is cybersecurity.
 * Other vendors' security models (MAI-Cyber, Mythos) are deliberately not
 * captured and are not tagged here.
 */
export function inferSpecialty(
  id: string,
  providerId: string,
): { specialty: Specialty; basedOn?: string } | undefined {
  if (providerId !== 'openai') return undefined;
  const config = /^(.+)-(healthcare|law)$/.exec(id);
  if (config) {
    return { specialty: config[2] === 'law' ? 'legal' : 'healthcare', basedOn: config[1]! };
  }
  if (id.includes('rosalind')) return { specialty: 'life-sciences' };
  if (id.includes('-cyber')) return { specialty: 'cybersecurity' };
  return undefined;
}

/**
 * The one-line note under a specialized model's badge: "A healthcare version
 * of GPT-6 Luna, same price" when it is a configuration of a model the
 * catalog lists at the same rates, otherwise the group's description.
 */
export function specialtyNote(model: Model, twin: Model | undefined): string | undefined {
  const info = specialtyInfo(model);
  if (!info) return undefined;
  if (twin && model.basedOn === twin.id && samePriceAs(model, twin)) {
    return `A ${info.label.toLowerCase()} version of ${twin.displayName}, same price.`;
  }
  return info.description;
}

/** Same base rates (input, output, cached input) as its twin. */
export function samePriceAs(model: Model, twin: Model): boolean {
  return (
    twin.pricing.input === model.pricing.input &&
    twin.pricing.output === model.pricing.output &&
    (twin.pricing.cachedInput ?? null) === (model.pricing.cachedInput ?? null)
  );
}

/**
 * The publishing pipeline's strict check: every group is one this build knows,
 * and every `basedOn` names a model in the same catalog that is not itself
 * specialized. Not part of `validateCatalog`, which installed apps run: a
 * group added later must not make their catalog invalid.
 */
export function validateSpecialties(catalog: PricingCatalog): string[] {
  const errors: string[] = [];
  const byId = new Map(catalog.models.map((model) => [model.id, model]));
  for (const model of catalog.models) {
    if (model.specialty !== undefined && !isSpecialty(model.specialty)) {
      errors.push(
        `${model.id}: specialty "${String(model.specialty)}" is not one of ${SPECIALTY_IDS.join(', ')}`,
      );
    }
    if (model.basedOn !== undefined) {
      const twin = byId.get(model.basedOn);
      if (model.specialty === undefined) errors.push(`${model.id}: basedOn is set but specialty is not`);
      if (model.basedOn === model.id) errors.push(`${model.id}: basedOn points at itself`);
      else if (!twin) errors.push(`${model.id}: basedOn "${model.basedOn}" is not a model in the catalog`);
      else if (twin.specialty !== undefined) {
        errors.push(`${model.id}: basedOn "${model.basedOn}" is itself a specialized model`);
      }
    }
    if (model.specialty !== undefined && (typeof model.access !== 'string' || model.access.length === 0)) {
      errors.push(`${model.id}: a specialized model needs an access note`);
    }
    if (model.specialty !== undefined && model.capabilityIndex !== undefined) {
      errors.push(`${model.id}: a specialized model is not scored (capabilityIndex must be unset)`);
    }
    if (
      model.limitsEstimated === true &&
      (typeof model.limitsNote !== 'string' || model.limitsNote.length === 0)
    ) {
      errors.push(`${model.id}: estimated limits need a limitsNote saying so`);
    }
  }
  return errors;
}
