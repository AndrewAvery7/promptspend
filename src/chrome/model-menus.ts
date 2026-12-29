/**
 * Fills an estimator's second, third and fourth model menus from the first.
 * The page carries the full list once (`modelMenus()` in
 * src/lib/seo/media-parts.ts); each other menu arrives holding only its choice.
 */
export function fillModelMenus(menus: readonly HTMLSelectElement[]): void {
  const [full, ...rest] = menus;
  if (!full) return;
  for (const menu of rest) {
    const chosen = menu.value;
    menu.replaceChildren(
      ...[...full.options].map(
        (option) => new Option(option.text, option.value, false, option.value === chosen),
      ),
    );
    menu.value = chosen;
  }
}
