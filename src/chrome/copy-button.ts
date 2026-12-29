/**
 * Copy buttons on the generated pages: `<button data-copy="id" hidden>` copies
 * the text of the element with that id.
 *
 * The snippet itself is ordinary selectable text, so the page is complete
 * without this file. The button stays hidden until it can work. It sends
 * nothing anywhere and stores nothing.
 */
const RESET_MS = 2_000;

export function setUpCopyButtons(
  root: ParentNode,
  clipboard: Pick<Clipboard, 'writeText'> | undefined,
): void {
  if (!clipboard) return;
  for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
    const source = root.querySelector(`#${button.dataset.copy}`);
    if (!source) continue;
    const label = button.textContent ?? '';
    // Announced by screen readers without moving the reader's place.
    button.setAttribute('aria-live', 'polite');
    button.hidden = false;
    button.addEventListener('click', () => {
      const show = (text: string): void => {
        button.textContent = text;
        setTimeout(() => (button.textContent = label), RESET_MS);
      };
      clipboard.writeText(source.textContent ?? '').then(
        () => show('Copied'),
        () => show('Select the text to copy it'),
      );
    });
  }
}

setUpCopyButtons(document, navigator.clipboard);
