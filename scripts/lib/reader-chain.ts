/**
 * Which AI reads the vendor pages, what happens when it cannot, and what the
 * reading cost.
 *
 * The backup used to take over only when the first reader's key was refused.
 * An outage, an empty balance or a slow morning is just as final for the page
 * in hand, so those pages went unread with a working key unused beside it.
 * Now a page that fails is read by the next reader straight away, and a reader
 * that fails twice running is set aside for the rest of the morning.
 */
import type { Model } from '../../src/lib/pricing/types';
import type { Checkable, PageExtraction } from './vendor-check';

/** Tokens one call used. `inputTokens` is the whole prompt, cached or not. */
export interface TokenUse {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
}

/** One reading of one page. Nothing about the record goes in. */
export interface Reader {
  /** `provider/model`, recorded in the report so a reading can be traced. */
  label: string;
  /** Reports the tokens of every call it makes, including one that fails later. */
  read(
    url: string,
    rows: Checkable[],
    pageText: string,
    used: (tokens: TokenUse) => void,
  ): Promise<PageExtraction>;
}

export interface ReaderUsage extends TokenUse {
  reader: string;
  calls: number;
  /** Pages this reader could not read. */
  failures: number;
  /** At the rates this catalog publishes; null when it does not list the model. */
  costUsd: number | null;
}

/** Failures in a row before a reader is set aside for the morning. */
export const FAILURES_BEFORE_SWITCH = 2;

export interface ReaderChain {
  read(
    url: string,
    rows: Checkable[],
    pageText: string,
  ): Promise<{ extraction: PageExtraction; reader: string }>;
  usage(models: readonly Model[]): ReaderUsage[];
}

export function readerChain(
  readers: readonly Reader[],
  options: { keyRejected?: (error: unknown) => boolean; warn?: (message: string) => void } = {},
): ReaderChain {
  const { keyRejected = () => false, warn = () => {} } = options;
  const state = readers.map((reader) => ({
    reader,
    failuresInARow: 0,
    out: false,
    calls: 0,
    failures: 0,
    tokens: { inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 },
  }));

  return {
    async read(url, rows, pageText) {
      // When every reader has been set aside, the last one still gets a try:
      // a page nobody attempted is worse than one more failed call.
      const usable = state.filter((entry) => !entry.out);
      const order = usable.length > 0 ? usable : state.slice(-1);
      let last: unknown = new Error('no reader is configured');
      for (const [at, entry] of order.entries()) {
        try {
          const extraction = await entry.reader.read(url, rows, pageText, (tokens) => {
            entry.calls += 1;
            entry.tokens.inputTokens += tokens.inputTokens;
            entry.tokens.cachedInputTokens += tokens.cachedInputTokens;
            entry.tokens.cacheWriteTokens += tokens.cacheWriteTokens;
            entry.tokens.outputTokens += tokens.outputTokens;
          });
          entry.failuresInARow = 0;
          return { extraction, reader: entry.reader.label };
        } catch (error) {
          last = error;
          entry.failures += 1;
          entry.failuresInARow += 1;
          const reason = (error instanceof Error ? error.message : String(error)).slice(0, 160);
          const refused = keyRejected(error);
          const next = order[at + 1]?.reader.label;
          if (!entry.out && (refused || entry.failuresInARow >= FAILURES_BEFORE_SWITCH)) {
            entry.out = true;
            warn(
              `::warning::${entry.reader.label} ${refused ? 'rejected its key' : `failed ${entry.failuresInARow} pages running`} ` +
                `(${reason})${refused ? ' — check the secret' : ''}.${next ? ` Continuing with ${next}.` : ''}`,
            );
          } else if (next) {
            warn(`  · ${entry.reader.label} could not read this page (${reason}) — trying ${next}`);
          }
        }
      }
      throw last;
    },
    usage(models) {
      return state
        .filter((entry) => entry.calls > 0 || entry.failures > 0)
        .map((entry) => ({
          reader: entry.reader.label,
          calls: entry.calls,
          failures: entry.failures,
          ...entry.tokens,
          costUsd: costOf(entry.reader.label, entry.tokens, models),
        }));
    },
  };
}

/** What the tokens cost at this catalog's own rates for the model that read. */
export function costOf(label: string, tokens: TokenUse, models: readonly Model[]): number | null {
  const name = label.slice(label.indexOf('/') + 1);
  const model = models.find((candidate) => candidate.id === name || candidate.id.endsWith(`-${name}`));
  if (!model) return null;
  const { input, output, cachedInput = input, cacheWrite = input } = model.pricing;
  const fresh = tokens.inputTokens - tokens.cachedInputTokens - tokens.cacheWriteTokens;
  const usd =
    (fresh * input +
      tokens.cachedInputTokens * cachedInput +
      tokens.cacheWriteTokens * cacheWrite +
      tokens.outputTokens * output) /
    1e6;
  return Math.round(usd * 1e6) / 1e6;
}

/** Tokens from a DeepSeek reply: `prompt_tokens` already includes the cached ones. */
export function deepseekTokens(payload: unknown): TokenUse {
  const usage = (payload as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const count = (key: string): number => (typeof usage[key] === 'number' ? (usage[key] as number) : 0);
  return {
    inputTokens: count('prompt_tokens'),
    cachedInputTokens: count('prompt_cache_hit_tokens'),
    cacheWriteTokens: 0,
    outputTokens: count('completion_tokens'),
  };
}

/** Tokens from a Claude reply: `input_tokens` is only the part no cache served. */
export function claudeTokens(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}): TokenUse {
  const cached = usage.cache_read_input_tokens ?? 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  return {
    inputTokens: usage.input_tokens + cached + written,
    cachedInputTokens: cached,
    cacheWriteTokens: written,
    outputTokens: usage.output_tokens,
  };
}
