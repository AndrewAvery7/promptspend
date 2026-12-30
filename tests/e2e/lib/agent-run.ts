import { expect, type Page } from '@playwright/test';
import { DEFAULT_SCENARIO, encodeScenario, type Scenario } from '../../../src/lib/url/scenario';

const RUN = {
  modelIds: ['claude-sonnet-5'],
  systemTokens: 6000,
  userTokens: 500,
  outputTokens: 400,
  turns: 12,
  followUpTokens: 1500,
  successRate: 0.8,
  retryRate: 0.1,
  conversationsPerDay: 200,
} satisfies Partial<Scenario>;

/**
 * Opens the calculator on an agent run. The address is written by the app's own
 * encoder: one typed by hand (`turns=12&ok=80`) was quietly read as something
 * else, and the test then checked a run nobody had asked for.
 */
export async function openAgentRun(page: Page, extra: Partial<Scenario> = {}) {
  const run = { ...DEFAULT_SCENARIO, ...RUN, ...extra };
  await page.goto(`/?${encodeScenario(run)}`);
  await expect(page.getByRole('heading', { name: 'Where the cost builds up' })).toBeVisible();
  await expect(page.locator('#field-turns')).toHaveValue(String(Math.min(run.turns, 50)));
  await expect(page.locator('#field-agent-success')).toHaveValue(String(run.successRate * 100));
}
