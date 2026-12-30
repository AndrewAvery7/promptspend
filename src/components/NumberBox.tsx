import { PRIVATE_BOX } from '@/lib/analytics/private-box';
import { useState } from 'react';
import { fitAmount, readAmount, showAmount } from '@/lib/amount';

interface NumberBoxProps {
  id: string;
  /** Spoken name, when the visible label belongs to the slider beside this. */
  label?: string;
  value: number;
  min: number;
  max: number;
  /** Arrow up and down move by this. */
  step?: number;
  /** Refuse fractions, for things that come in ones. */
  whole?: boolean;
  /** Shown after the box: "tokens", "%". */
  unit?: string;
  wide?: boolean;
  onChange: (value: number) => void;
}

interface Editing {
  /** Exactly what has been typed. Empty is allowed: that is how you clear it. */
  text: string;
  /** What the box held before, which costs go back to while it is empty. */
  before: number;
  /** The last value handed to the estimate, to notice a change from elsewhere. */
  sent: number;
}

/**
 * A number you can type.
 *
 * The box used to be a controlled number input clamped on every keystroke, so
 * clearing "1500" snapped to the minimum of 1 and typing 5000 made 15000: a
 * wrong bill with nothing on screen to say so. Now the text belongs to the
 * visitor until they leave the box. Each readable amount updates the costs as
 * it is typed, and anything the estimate cannot use says what it used instead.
 */
export function NumberBox({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  whole = false,
  unit,
  wide = false,
  onChange,
}: NumberBoxProps) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [message, setMessage] = useState<{ text: string; forValue: number } | null>(null);

  // The slider, an example or Reset moved this while text was still in the box:
  // the new number wins, or the box would show one amount and price another.
  if (editing && editing.sent !== value) setEditing(null);
  if (message && message.forValue !== value) setMessage(null);

  const say = (text: string, forValue: number) => setMessage(text ? { text, forValue } : null);

  const type = (text: string) => {
    const before = editing?.before ?? value;
    const typed = readAmount(text);
    const fitted = typed.kind === 'number' ? fitAmount(typed.value, { min, max, whole }) : null;
    const next = fitted?.value ?? before;
    setEditing({ text, before, sent: next });
    say(fitted?.message ?? '', next);
    if (next !== value) onChange(next);
  };

  const leave = () => {
    if (!editing) return;
    const typed = readAmount(editing.text);
    if (typed.kind !== 'number') {
      const ask = typed.kind === 'empty' ? `Enter at least ${showAmount(min)}.` : 'Enter a number.';
      say(`${ask} Costs still use ${showAmount(value)}.`, value);
    }
    setEditing(null);
  };

  const nudge = (direction: 1 | -1) => {
    const next = Math.min(max, Math.max(min, Number((value + direction * step).toFixed(6))));
    setEditing(null);
    if (next !== value) onChange(next);
  };

  const messageId = `${id}-message`;
  return (
    <span className={`number-box${wide ? ' number-box--wide' : ''}`}>
      <input
        {...PRIVATE_BOX}
        id={id}
        className="number-input"
        type="text"
        inputMode={whole ? 'numeric' : 'decimal'}
        autoComplete="off"
        aria-label={label}
        aria-describedby={message ? messageId : undefined}
        style={wide ? undefined : { width: `${showAmount(max).length + 3}ch` }}
        value={editing?.text ?? showAmount(value)}
        onChange={(event) => type(event.target.value)}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key === 'Enter') leave();
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            nudge(event.key === 'ArrowUp' ? 1 : -1);
          }
        }}
      />
      {unit && <span className="number-box__unit">{unit}</span>}
      {/* Always present, so a screen reader hears the message arrive. */}
      <span className="number-box__message" id={messageId} aria-live="polite">
        {message?.text}
      </span>
    </span>
  );
}
