import { useEffect, useRef, useState } from 'react';
import type { ComparisonRow } from '@/lib/engine/cost';
import { formatMoney } from '@/lib/engine/format';
import { announce, onAnnounce } from '@/lib/announce';

/** A pause this long means the slider has been let go. */
const SETTLED_MS = 1000;

/** "Cheapest: DeepSeek V4.1 Flash, $1,526 a month. 4 models compared." */
export function resultSentence(rows: readonly ComparisonRow[]): string {
  const cheapest = rows[0];
  if (!cheapest) return 'No models selected.';
  const cost = `${cheapest.model.displayName}, ${formatMoney(cheapest.scaled.perMonth)} a month.`;
  return rows.length === 1 ? cost : `Cheapest: ${cost} ${rows.length} models compared.`;
}

/**
 * The page's one status line, never seen and always there.
 *
 * It says the new cost once a change has settled: a sentence per slider step
 * would talk over the slider's own value.
 */
export function LiveStatus({ rows }: { rows: readonly ComparisonRow[] }) {
  const [message, setMessage] = useState('');
  const sentence = resultSentence(rows);
  const said = useRef(sentence);

  // The same words twice are no change to a screen reader; a trailing space is.
  useEffect(
    () => onAnnounce((next) => setMessage((current) => (current === next ? `${next}\u00a0` : next))),
    [],
  );

  useEffect(() => {
    if (said.current === sentence) return;
    const timer = window.setTimeout(() => {
      said.current = sentence;
      announce(sentence);
    }, SETTLED_MS);
    return () => window.clearTimeout(timer);
  }, [sentence]);

  return (
    <p className="visually-hidden" role="status">
      {message}
    </p>
  );
}
