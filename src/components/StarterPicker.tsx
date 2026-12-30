import type { ExampleTier } from '@/lib/select/example-models';
import type { Workload } from '@/lib/engine/cost';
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
  id: string;
  label: string;
  /** What it fills in. Anything left out goes back to the plain setting. */
  set: Partial<Scenario> & Workload & { conversationsPerDay: number };
  /** Where its caching, retries and days come from: our judgment of that kind
   *  of app, said beside them so nobody takes them for measurements. */
  why: string;
  /** Provider ids, in the order their models are listed. */
  vendors: readonly string[];
  tier: ExampleTier;
}

export const STARTERS: readonly Starter[] = [
  {
    id: 'support',
    label: 'Support chatbot',
    // A long-ish policy prompt, short questions, short answers, a few back-and-forths.
    set: {
      systemTokens: 1200,
      userTokens: 150,
      outputTokens: 300,
      turns: 6,
      conversationsPerDay: 2000,
      cacheReuse: 'both',
      retryRate: 0.02,
    },
    why: 'Every chat opens with the same policy prompt and visitors come all month, so both caches are used.',
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'small',
  },
  {
    id: 'rag',
    label: 'Document Q&A (RAG)',
    // The retrieved passages ride in the user message, which is what makes it big.
    set: {
      systemTokens: 600,
      userTokens: 4000,
      outputTokens: 400,
      turns: 3,
      conversationsPerDay: 1000,
      cacheReuse: 'history',
      retryRate: 0.02,
      daysPerMonth: 22,
    },
    why: 'Follow-up questions re-send the passages already found. An office tool, used on working days.',
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'mid',
  },
  {
    id: 'coding',
    label: 'Coding assistant',
    // File context in every message, long answers, long sessions, fewer of them.
    set: {
      systemTokens: 2500,
      userTokens: 3000,
      outputTokens: 1200,
      turns: 10,
      conversationsPerDay: 500,
      cacheReuse: 'both',
      retryRate: 0.05,
      daysPerMonth: 22,
    },
    why: 'Long sessions re-send the same files, and tool calls fail more often than chat. Working days only.',
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'mid',
  },
  {
    id: 'summarize',
    label: 'Summarizing long documents',
    // One long document in, one summary out, no conversation.
    set: {
      systemTokens: 300,
      userTokens: 12000,
      outputTokens: 800,
      turns: 1,
      conversationsPerDay: 300,
      retryRate: 0.02,
      daysPerMonth: 22,
    },
    why: 'Each document is new, so there is nothing to cache. Office work, on working days.',
    vendors: ['google', 'anthropic', 'openai', 'deepseek'],
    tier: 'small',
  },
  {
    id: 'extract',
    label: 'Classification / extraction at scale',
    // Tiny structured output, one shot, a very large number of calls.
    set: {
      systemTokens: 500,
      userTokens: 600,
      outputTokens: 60,
      turns: 1,
      conversationsPerDay: 50000,
      retryRate: 0.02,
      offPeakShare: 0.79,
    },
    why: 'The prompt is too short for most vendors to cache. Runs around the clock, so 79% falls outside DeepSeek’s peak hours.',
    vendors: ['openai', 'google', 'anthropic', 'deepseek'],
    tier: 'small',
  },
];

/** The assumptions an example sets back to plain unless it names them. */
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
  return STARTERS.find(({ set }) =>
    (Object.keys({ ...PLAIN, ...set }) as (keyof Scenario)[]).every(
      (key) => scenario[key] === { ...PLAIN, ...set }[key],
    ),
  );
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
        Illustrative starting points, not measurements — they fill in the sizes, daily volume, caching and a
        few models to compare. Adjust them to match your app.
      </p>
    </div>
  );
}
