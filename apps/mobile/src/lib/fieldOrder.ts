import { Keyboard, type TextInputInstance } from 'react-native';

/** Number fields on screen, so the keyboard bar can move between them. */
interface Field {
  isActive: () => boolean;
  input: () => TextInputInstance | null;
}

const fields = new Set<Field>();

export function registerField(field: Field): () => void {
  fields.add(field);
  return () => void fields.delete(field);
}

/**
 * Focuses the field above or below, by position on screen: fields come and go
 * (Advanced, pasted text), so the order they were created in is not the order
 * a person sees. The last field closes the keyboard.
 */
export async function moveToField(from: Field, step: -1 | 1): Promise<void> {
  const placed = await Promise.all(
    [...fields]
      .filter((field) => field.isActive())
      .map(async (field) => ({ field, ...(await position(field.input())) })),
  );
  const ordered = placed.sort((a, b) => a.y - b.y || a.x - b.x);
  const next = ordered[ordered.findIndex(({ field }) => field === from) + step];
  if (next) next.field.input()?.focus();
  else if (step === 1) Keyboard.dismiss();
}

function position(input: TextInputInstance | null): Promise<{ x: number; y: number }> {
  return new Promise((resolve) => {
    if (!input) resolve({ x: Infinity, y: Infinity });
    else input.measureInWindow((x, y) => resolve({ x, y }));
  });
}
