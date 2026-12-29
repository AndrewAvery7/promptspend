import type { ExampleTier } from '@/lib/select/example-models';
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
  systemTokens: number;
  userTokens: number;
  outputTokens: number;
  turns: number;
  conversationsPerDay: number;
  /** Provider ids, in the order their models are listed. */
  vendors: readonly string[];
  tier: ExampleTier;
}

export const STARTERS: readonly Starter[] = [
  {
    id: 'support',
    label: 'Support chatbot',
    // A long-ish policy prompt, short questions, short answers, a few back-and-forths.
    systemTokens: 1200,
    userTokens: 150,
    outputTokens: 300,
    turns: 6,
    conversationsPerDay: 2000,
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'small',
  },
  {
    id: 'rag',
    label: 'Document Q&A (RAG)',
    // The retrieved passages ride in the user message, which is what makes it big.
    systemTokens: 600,
    userTokens: 4000,
    outputTokens: 400,
    turns: 3,
    conversationsPerDay: 1000,
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'mid',
  },
  {
    id: 'coding',
    label: 'Coding assistant',
    // File context in every message, long answers, long sessions, fewer of them.
    systemTokens: 2500,
    userTokens: 3000,
    outputTokens: 1200,
    turns: 10,
    conversationsPerDay: 500,
    vendors: ['anthropic', 'openai', 'google', 'deepseek'],
    tier: 'mid',
  },
  {
    id: 'summarize',
    label: 'Summarizing long documents',
    // One long document in, one summary out, no conversation.
    systemTokens: 300,
    userTokens: 12000,
    outputTokens: 800,
    turns: 1,
    conversationsPerDay: 300,
    vendors: ['google', 'anthropic', 'openai', 'deepseek'],
    tier: 'small',
  },
  {
    id: 'extract',
    label: 'Classification / extraction at scale',
    // Tiny structured output, one shot, a very large number of calls.
    systemTokens: 500,
    userTokens: 600,
    outputTokens: 60,
    turns: 1,
    conversationsPerDay: 50000,
    vendors: ['openai', 'google', 'anthropic', 'deepseek'],
    tier: 'small',
  },
];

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
  return STARTERS.find(
    (starter) =>
      starter.systemTokens === scenario.systemTokens &&
      starter.userTokens === scenario.userTokens &&
      starter.outputTokens === scenario.outputTokens &&
      starter.turns === scenario.turns &&
      starter.conversationsPerDay === scenario.conversationsPerDay,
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
        Illustrative starting points, not measurements — they fill in the sizes, turns, daily volume and a few
        models to compare. Adjust them to match your app.
      </p>
    </div>
  );
}
