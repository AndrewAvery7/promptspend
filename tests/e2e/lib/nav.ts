import type { Locator, Page } from '@playwright/test';

/**
 * Getting around the app the way a visitor at this width does.
 *
 * On a phone the header is a logo, search and a Menu button, and steps 2 and 3
 * of the calculator are folded to a summary, so a test that wants a view or a
 * field has to open it first.
 */
export const isPhoneHeader = (page: Page): boolean => (page.viewportSize()?.width ?? 0) <= 760;

/** Open one of the app's views from the header, through the Menu on a phone. */
export async function openView(page: Page, view: string): Promise<void> {
  if (isPhoneHeader(page)) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await menuSheet(page).getByRole('button', { name: view, exact: true }).click();
    return;
  }
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: view, exact: true })
    .click();
}

export const menuSheet = (page: Page): Locator => page.getByRole('navigation', { name: 'Menu' });

/** Unfold the workload and traffic steps, which are summaries on a phone. */
export async function openSteps(page: Page): Promise<void> {
  if (!isPhoneHeader(page)) return;
  await page.getByRole('button', { name: 'Edit One chat or agent run' }).click();
  await page.getByRole('button', { name: 'Edit Traffic and revenue' }).click();
}

/** Show the list of models to choose from, which a phone keeps closed. */
export async function openPicker(page: Page): Promise<void> {
  if (isPhoneHeader(page)) await page.getByRole('button', { name: 'Add or change models' }).click();
}
