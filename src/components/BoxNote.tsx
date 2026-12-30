import { PRIVACY_URL } from '@/config';
import { BOX_NOTE, BOX_NOTE_ANCHOR } from '@/lib/analytics/box-note';

/** Where the text in the box above it goes: nowhere. */
export function BoxNote() {
  return (
    <p className="field__note">
      {BOX_NOTE} <a href={PRIVACY_URL + BOX_NOTE_ANCHOR}>How we check</a>
    </p>
  );
}
