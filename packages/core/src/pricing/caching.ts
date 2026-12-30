import type { Model } from './types';

/**
 * The shortest request a vendor will cache, in tokens, or 0 where its page
 * gives no fixed figure. A shorter one runs normally and is billed in full.
 *
 * Read on 2026-12-29:
 *   https://platform.claude.com/docs/en/build-with-claude/prompt-caching
 *   https://developers.openai.com/api/docs/guides/prompt-caching (GPT-5.6 and
 *     later, the models it charges a cache write for; older ones vary by request)
 *   https://ai.google.dev/gemini-api/docs/caching
 *   https://www.alibabacloud.com/help/en/model-studio/explicit-cache-qwen4
 */
export function cacheMinimumTokens({ id, providerId, pricing }: Model): number {
  if (providerId === 'anthropic') {
    if (/opus-4-[56]|haiku-4-5/.test(id)) return 4096;
    if (/opus-4-7/.test(id)) return 2048;
    if (/opus-4-[18]|sonnet-4-6|sonnet-5$/.test(id)) return 1024;
    return 512;
  }
  if (providerId === 'google') return /gemini-2\.5/.test(id) ? 2048 : 4096;
  return pricing.cacheWrite !== undefined && /^gpt-|qwen4/.test(id) ? 1024 : 0;
}

/**
 * Which parts of a request are read from the vendor's cache: the conversation
 * so far, a system prompt other conversations have already cached, or both.
 */
export type CacheReuse = 'none' | 'history' | 'prompt' | 'both';

export const reusesHistory = (reuse: CacheReuse): boolean => reuse === 'history' || reuse === 'both';
export const reusesPrompt = (reuse: CacheReuse): boolean => reuse === 'prompt' || reuse === 'both';

export function cacheReuse(history: boolean, prompt: boolean): CacheReuse {
  return history ? (prompt ? 'both' : 'history') : prompt ? 'prompt' : 'none';
}
