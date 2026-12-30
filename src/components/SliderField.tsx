import { LIMITS } from '@/lib/url/scenario';
import { formatCount } from '@/lib/engine/format';
import type { useEstimator } from '@/state/useEstimator';
import { NumberBox } from './NumberBox';

interface SliderFieldProps {
  id: string;
  label: string;
  field: keyof typeof LIMITS;
  estimator: ReturnType<typeof useEstimator>;
  /** The slider's own range: shorter than what may be typed. */
  range: readonly [number, number];
  step?: number;
  unit: string;
  /** The amount in words, for a screen reader. */
  say: (amount: string) => string;
  note?: string;
}

/** A whole number with a slider and a box to type it in. */
export function SliderField({
  id,
  label,
  field,
  estimator,
  range,
  step = 1,
  unit,
  say,
  note,
}: SliderFieldProps) {
  const value = estimator.scenario[field] ?? 0;
  const change = (next: number) => estimator.updateNumber(field, next);
  return (
    <div className="field">
      <div className="field__label">
        <label htmlFor={id}>{label}</label>
        <NumberBox
          id={`${id}-exact`}
          label={`${label}, exact number`}
          value={value}
          min={LIMITS[field][0]}
          max={LIMITS[field][1]}
          step={step}
          whole
          unit={unit}
          onChange={change}
        />
      </div>
      <input
        id={id}
        type="range"
        min={range[0]}
        max={range[1]}
        step={step}
        value={value}
        aria-valuetext={say(formatCount(value))}
        onChange={(event) => change(Number(event.target.value))}
      />
      {note && <p className="field__note">{note}</p>}
    </div>
  );
}
