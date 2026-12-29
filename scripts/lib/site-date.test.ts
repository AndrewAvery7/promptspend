import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { effectivePricing } from '../../src/lib/engine/cost';
import type { Pricing } from '../../src/lib/pricing/types';
import { dayToTurnTo, recordedDay, siteDate } from './site-date';

const promo = (until: string) => ({
  pricing: { input: 1.5, output: 7.5, intro: { input: 0.75, output: 3.75, until } } as unknown as Pricing,
});
const at = (time: string): Date => new Date(time);
const SYNCED = { generatedAt: '2026-12-31T07:20:00.000Z' };

describe('the day the pages price themselves on', () => {
  it('shows the regular price from midnight after the last promotional day', () => {
    const model = promo('2026-12-31');
    const day = dayToTurnTo([model], siteDate(SYNCED, '2026-12-29'), at('2027-01-01T00:05:00Z'));
    expect(day).toBe('2027-01-01');
    // Without the turn a rebuild prints the ended price again: the fault this fixes.
    expect(effectivePricing(model.pricing, siteDate(SYNCED, '2026-12-29')).input).toBe(0.75);
    expect(effectivePricing(model.pricing, siteDate(SYNCED, day!)).input).toBe(1.5);
  });

  it.each([
    ['its last day is not over', promo('2026-12-31'), '2026-12-31T23:59:59Z'],
    ['it ended before the pages were priced', promo('2026-12-30'), '2027-01-01T00:05:00Z'],
    ['the model has no promotion', { pricing: { input: 1, output: 2 } as Pricing }, '2027-01-01T00:05:00Z'],
  ])('does nothing when %s', (_why, model, now) => {
    expect(dayToTurnTo([model], siteDate(SYNCED, '2026-12-29'), at(now))).toBeNull();
  });

  it('turns once, so a second try the same night does nothing', () => {
    expect(
      dayToTurnTo([promo('2026-12-31')], siteDate(SYNCED, '2027-01-01'), at('2027-01-01T01:35:00Z')),
    ).toBeNull();
  });

  it('catches up on a missed night with the latest day', () => {
    const models = [promo('2026-12-31'), promo('2027-01-03'), promo('2027-05-16')];
    expect(dayToTurnTo(models, siteDate(SYNCED, '2026-12-29'), at('2027-01-05T00:05:00Z'))).toBe(
      '2027-01-04',
    );
  });

  it('follows the catalog again as soon as a newer sync is published', () => {
    expect(siteDate({ generatedAt: '2027-01-01T07:20:00.000Z' }, '2027-01-01')).toEqual(
      at('2027-01-01T07:20:00.000Z'),
    );
  });

  it('reads the recorded day, and refuses a damaged file', () => {
    expect(recordedDay()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(() => recordedDay('{"pricesAsOf":"soon"}')).toThrow('pricesAsOf');
  });
});

describe('the midnight rebuild', () => {
  const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/turn-site-date.yml'), 'utf8');
  const commands = workflow.replace(/^\s*#.*$/gm, '');

  it('starts the deploy, and never the sync or the alerts', () => {
    expect(commands.match(/gh workflow run \S+/g)).toEqual(['gh workflow run deploy.yml']);
    expect(commands).not.toMatch(/sync-pricing|notify-alerts|secrets\./);
  });

  it('commits no price file', () => {
    const added = /git add (.*)/.exec(commands)?.[1]?.split(' ') ?? [];
    expect(added).toContain('data/site-date.json');
    expect(added).toContain('data/published-pages.json');
    expect(added.filter((file) => /public\/data|overrides|changelog/.test(file))).toEqual([]);
  });
});
