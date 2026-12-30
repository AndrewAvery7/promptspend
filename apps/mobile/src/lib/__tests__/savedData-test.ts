import { PLAIN_ASSUMPTIONS } from '@/lib/costAssumptions';
import {
  addScenario,
  MAX_SAVED_SCENARIOS,
  mergeSavedData,
  mergeSummary,
  readSavedDataFile,
  savedDataFile,
} from '@/lib/savedData';
import type { SavedScenario } from '@/state/useLaunchState';

const scenario = (id: string): SavedScenario => ({
  assumptions: PLAIN_ASSUMPTIONS,
  batchEnabled: false,
  cacheEnabled: false,
  cacheSharePercent: 0,
  comparisonIds: ['claude-sonnet-5'],
  id,
  name: `Scenario ${id}`,
  pastedFields: [],
  reasoningMultiplier: 1,
  savedAt: '2026-12-28T12:00:00.000Z',
  selectedId: 'claude-sonnet-5',
  workload: {
    conversationsPerDay: 100,
    monthlyActiveUsers: 1000,
    outputTokens: 200,
    revenuePerUserPerMonth: 0,
    systemTokens: 50,
    turns: 3,
    userTokens: 40,
  },
});
const many = (count: number, prefix = 's') =>
  Array.from({ length: count }, (_, index) => scenario(`${prefix}${index}`));

describe('the 50-scenario limit', () => {
  test('a full list is never trimmed without being told to', () => {
    const full = many(MAX_SAVED_SCENARIOS);
    expect(() => addScenario(full, scenario('new'))).toThrow(/50 saved scenarios/);
    const replaced = addScenario(full, scenario('new'), true);
    expect(replaced).toHaveLength(MAX_SAVED_SCENARIOS);
    expect(replaced[0]?.id).toBe('new');
    expect(replaced.some((item) => item.id === 's49')).toBe(false);
  });

  test('the fiftieth fits, and an undo of a delete does not count itself twice', () => {
    expect(addScenario(many(49), scenario('new'))).toHaveLength(50);
    expect(addScenario(many(50), scenario('s3'))).toHaveLength(50);
  });
});

describe('the saved-data file', () => {
  const data = { favorites: ['gpt-5.4'], savedScenarios: many(2) };

  test('comes back exactly as it left', () => {
    expect(readSavedDataFile(savedDataFile(data))).toEqual(data);
  });

  test('from an older version comes back with the settings that version priced with', () => {
    const older = scenario('a');
    delete older.assumptions;
    const file = savedDataFile({ favorites: [], savedScenarios: [older] });
    expect(readSavedDataFile(file).savedScenarios).toEqual([scenario('a')]);
  });

  test('carries no pasted text, even if a scenario object holds some', () => {
    const leaky = { ...scenario('a'), promptText: 'secret words' } as SavedScenario;
    expect(savedDataFile({ favorites: [], savedScenarios: [leaky] })).not.toContain('secret words');
  });

  test.each(['', 'not json', '[]', '{}', '{"app":"Other","version":3}', '{"app":"PromptSpend","version":9}'])(
    'refuses %j',
    (text) => {
      expect(() => readSavedDataFile(text)).toThrow('This is not a PromptSpend saved-data file.');
    },
  );

  test('leaves out a scenario with impossible values', () => {
    const file = JSON.parse(savedDataFile(data));
    file.savedScenarios[0].workload.turns = -4;
    expect(readSavedDataFile(JSON.stringify(file)).savedScenarios.map((item) => item.id)).toEqual(['s1']);
  });
});

describe('importing', () => {
  test('adds what is missing and leaves what is here alone', () => {
    const mine = { ...scenario('s0'), name: 'Renamed here' };
    const merge = mergeSavedData(
      { favorites: ['a'], savedScenarios: [mine] },
      { favorites: ['a', 'b'], savedScenarios: many(2) },
    );
    expect(merge.savedScenarios.map((item) => item.name)).toEqual(['Renamed here', 'Scenario s1']);
    expect(merge.favorites).toEqual(['a', 'b']);
    expect(mergeSummary(merge)).toBe('Added 1 saved scenario and 1 watched model.');
  });

  test('says how many did not fit instead of dropping them quietly', () => {
    const merge = mergeSavedData(
      { favorites: [], savedScenarios: many(48) },
      { favorites: [], savedScenarios: many(5, 'other') },
    );
    expect(merge.savedScenarios).toHaveLength(50);
    expect(merge.leftOut).toBe(3);
    expect(mergeSummary(merge)).toContain('3 scenarios did not fit');
  });

  test('importing the same file twice changes nothing', () => {
    const data = { favorites: ['a'], savedScenarios: many(2) };
    expect(mergeSummary(mergeSavedData(data, data))).toBe('Everything in that file is already here.');
  });
});
