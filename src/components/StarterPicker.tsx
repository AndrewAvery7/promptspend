import type { ExampleTier } from '@/lib/select/example-models';
import type { Workload } from '@/lib/engine/cost';
import { EXAMPLE_WORKLOADS, type ExampleWorkloadId } from '@/lib/example-workloads';
import type { Scenario } from '@/lib/url/scenario';

/**
 * "Start from an example" — a row of typical workloads that fill in step 2 and
 * step 3 in one press.
 *
 * Someone who has never measured a prompt has no idea whether a system prompt
 * is 200 tokens or 20,000, and three blank sliders give them nothing to push
 * against. A recognizable shape ("it's a support bot") gets them to a first
 * real number in one tap, and the sliders are right there to correct it.
 *
 * The numbers are the price pages' own (`example-workloads.ts`), with nothing
 * added: a name that is on both must show one bill on both. The first is also
 * the calculator's default, so it is pressed on a first visit, truthfully.
 *
 * These are illustrative orders of magnitude, not measurements or benchmarks —
 * the copy beside the chips says so, and nothing here should be read as a
 * claim about any one product's traffic. The user-message sizes stay inside
 * the sliders' own range (16,000) so a starter never puts a slider's thumb
 * past its end.
 *
 * An example names vendors and a price tier, not models. Which model that means
 * is worked out from the live catalog when the chip is pressed
 * (`src/lib/select/example-models.ts`), so it cannot go out of date.
 */
export interface Starter {
  id: ExampleWorkloadId;
  label: string;
  /** What it fills in. Caching, retries and the rest go back to plain, as on the price pages. */
  set: Workload & { conversationsPerDay: number };
  /** Provider ids, in the order their models are listed. */
  vendors: readonly string[];
  tier: ExampleTier;
}

function starter(id: ExampleWorkloadId, tier: ExampleTier, vendors: readonly string[]): Starter {
  const { label, workload, conversationsPerDay } = EXAMPLE_WORKLOADS[id];
  return { id, label, set: { ...workload, conversationsPerDay }, vendors, tier };
}

export const STARTERS: readonly Starter[] = [
  starter('chatbot', 'small', ['anthropic', 'openai', 'google', 'deepseek']),
  starter('document-search', 'mid', ['anthropic', 'openai', 'google', 'deepseek']),
  starter('coding-agent', 'mid', ['anthropic', 'openai', 'google', 'deepseek']),
  starter('summarizer', 'small', ['google', 'anthropic', 'openai', 'deepseek']),
  starter('classification', 'small', ['openai', 'google', 'anthropic', 'deepseek']),
];

/** The assumptions every example sets back to plain. */
const PLAIN = {
  cachedInputShare: 0,
  cacheReuse: 'none',
  useBatchApi: false,
  backgroundHours: 0,
  offPeakShare: 0,
  retryRate: 0,
  daysPerMonth: 30,
  followUpTokens: undefined,
  paidToolCalls: 0,
} as const satisfies Partial<Scenario>;

/**
 * The starter the current numbers still describe, if any.
 *
 * Derived from the scenario rather than remembered, so the pressed chip lets go
 * the moment the visitor moves any slider it set: from then on the numbers are
 * theirs, and a chip still claiming "Support chatbot" would be a small lie.
 * Models are not compared — swapping a model does not change what kind of app
 * it is.
 */
export function activeStarter(scenario: Scenario): Starter | undefined {
  return STARTERS.find(({ set }) => {
    const expected: Partial<Scenario> = { ...PLAIN, ...set };
    return (Object.keys(expected) as (keyof Scenario)[]).every((key) => scenario[key] === expected[key]);
  });
}

interface StarterPickerProps {
  scenario: Scenario;
  onPick: (starter: Starter) => void;
}

export function StarterPicker({ scenario, onPick }: StarterPickerProps) {
  const active = activeStarter(scenario);
  return (
    <div className="starter-picker" role="group" aria-labelledby="starter-picker-label">
      {/* Real buttons with `aria-pressed`, not a radio group: a starter is an
          action that fills in the form, and it can be "un-pressed" by editing
          any value — neither of which a radio button can express. Styled as
          the country filter's chips, the existing "this one is on" pattern. */}
      <p className="starter-picker__label" id="starter-picker-label">
        Start from an example:
      </p>
      <div className="starter-picker__chips">
        {STARTERS.map((starter) => (
          <button
            key={starter.id}
            type="button"
            className={`country-toggle starter-picker__chip${active?.id === starter.id ? ' is-on' : ''}`}
            aria-pressed={active?.id === starter.id}
            onClick={() => onPick(starter)}
          >
            {starter.label}
          </button>
        ))}
      </div>
      <p className="starter-picker__note">
        Illustrative starting points, not measurements, and the same examples as on our price pages. They fill
        in the sizes, the daily volume and a few models to compare. Adjust them to match your app.
      </p>
    </div>
  );
}
