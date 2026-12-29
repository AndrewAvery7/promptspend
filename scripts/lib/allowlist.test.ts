import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { matchFamily } from './normalize';
import { loadCaptureRules, readStartLine } from './capture-rules';

/**
 * The real filter file, not a fixture. `pipeline.test.ts` carries its own
 * small allowlist, so a typo in `data/models-allowlist.json` was only ever
 * caught by the next morning's sync. The patterns here are the ones that
 * decide what reaches the public catalog.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// The rules as the sync loads them: with the start line and the deliberate exclusions.
const ALLOWLIST = loadCaptureRules(ROOT);

const familyOf = (key: string): string | undefined => matchFamily(key, ALLOWLIST)?.id;

describe('data/models-allowlist.json', () => {
  it('names a declared provider for every family', () => {
    const providers = new Set(ALLOWLIST.providers.map((provider) => provider.id));
    for (const family of ALLOWLIST.families) {
      expect(providers.has(family.providerId), `${family.id} -> ${family.providerId}`).toBe(true);
    }
  });

  it('has only patterns that compile, and unique family ids', () => {
    const patterns = [
      ...ALLOWLIST.globalExclude,
      ...ALLOWLIST.families.flatMap((family) => [...family.include, ...(family.exclude ?? [])]),
      ...(ALLOWLIST.makerExclude ?? []),
      ...(ALLOWLIST.makers ?? []).flatMap((maker) => [...maker.include, ...(maker.exclude ?? [])]),
    ];
    for (const pattern of patterns) expect(() => new RegExp(pattern), pattern).not.toThrow();
    const ids = ALLOWLIST.families.map((family) => family.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('captures the models vendors list on their own pricing pages', () => {
    expect(familyOf('gpt-6-sol')).toBe('openai-gpt');
    expect(familyOf('gpt-6.1-sol')).toBe('openai-gpt');
    expect(familyOf('gpt-6-astra')).toBe('openai-gpt');
    expect(familyOf('gpt-6-luna')).toBe('openai-gpt');
    expect(familyOf('gemini/gemini-4-argon')).toBe('google-gemini');
    expect(familyOf('gemini/gemini-2.5-flash-lite')).toBe('google-gemini');
    expect(familyOf('xai/grok-build-0.1')).toBe('xai-grok');
    expect(familyOf('zai/glm-5.3-flash')).toBe('zai-glm');
    expect(familyOf('zai/glm-4.5-airx')).toBe('zai-glm');
    expect(familyOf('zai/glm-4-32b-0414-128k')).toBe('zai-glm');
    expect(familyOf('dashscope/qwen3.8-max')).toBe('alibaba-qwen');
  });

  it('captures the newer labs by their first-party keys only', () => {
    expect(familyOf('meta/muse-spark-1.3')).toBe('meta-muse');
    expect(familyOf('meta/muse-wonder-1.0')).toBe('meta-muse');
    expect(familyOf('xiaomi_mimo/mimo-v2.6-pro')).toBe('xiaomi-mimo');
    expect(familyOf('xiaomi_mimo/mimo-v2.6-flash')).toBe('xiaomi-mimo');
    expect(familyOf('inception/mercury-2')).toBe('inception-mercury');
    expect(familyOf('inception/mercury-2.5')).toBe('inception-mercury');
    expect(familyOf('azure_ai/MAI-Thinking-1')).toBe('microsoft-mai');
    expect(familyOf('azure_ai/MAI-Code-2-Flash')).toBe('microsoft-mai-code');
    expect(familyOf('azure_ai/MAI-Code-2')).toBe('microsoft-mai-code');
  });

  it('leaves out what the newer labs sell but a comparison cannot use', () => {
    const excluded = [
      'meta/muse-spark-1.2', // billed at the 1.3 rate: one row, like Grok 4.20
      'meta/muse-spark-1.3-contributor', // discount in exchange for training on your data
      'meta/muse-image-1.0', // not a chat model
      'inception/mercury-edit-2', // code-completion endpoint
      'azure_ai/MAI-Cyber-1-Flash', // restricted access
      'azure_ai/MAI-Code-1.1-Flash', // retiring
      'github_copilot/mai-code-2', // Copilot's copy; the catalog prices Microsoft from Foundry
      'azure_ai/MAI-DS-R1', // a DeepSeek derivative
      'tencent/glm-5.3-flashx', // other labs' models hosted by a cloud are not that lab's price
    ];
    for (const key of excluded) expect(familyOf(key), key).toBeUndefined();
  });

  it("captures ByteDance's Seed models from its international cloud only (added 2026-12-19)", () => {
    expect(familyOf('byteplus/dola-seed-2-1-turbo-260628')).toBe('bytedance-seed');
    expect(familyOf('byteplus/seed-2-0-pro-260328')).toBe('bytedance-seed');
    expect(familyOf('byteplus/seed-2-0-mini')).toBe('bytedance-seed');
    for (const key of [
      'volcengine/doubao-seed-2-1-turbo-260628', // China cloud, priced in yuan
      'byteplus/dola-seedream-5-5-261028', // image generation
      'byteplus/dreamina-seedance-2-6-261215', // video generation
      'byteplus/dola-seed-audio-1-5-261128', // audio generation
      'byteplus/deepseek-v4-1-flash-261214', // another lab hosted by BytePlus
      'byteplus/glm-5-4-261123', // another lab hosted by BytePlus
    ]) {
      expect(familyOf(key), key).toBeUndefined();
    }
  });

  it("captures Prime Intellect's own INTELLECT models but not the labs it hosts (added 2026-12-24)", () => {
    expect(familyOf('primeintellect/INTELLECT-4')).toBe('prime-intellect');
    expect(familyOf('primeintellect/PrimeIntellect/INTELLECT-4')).toBe('prime-intellect');
    for (const key of [
      'primeintellect/PrimeIntellect/INTELLECT-4-free', // the same model at $0
      'primeintellect/z-ai/glm-5.4', // another lab hosted by Prime Intellect
    ]) {
      expect(familyOf(key), key).toBeUndefined();
    }
  });

  it("captures Tencent's own Hy models but not what its cloud resells (since 2026-12-03)", () => {
    expect(familyOf('tencent/hy3')).toBe('tencent-hy');
    expect(familyOf('tencent/hy4-flash')).toBe('tencent-hy');
    const excluded = [
      'tencent/glm-5.3-flashx', // Z.ai's model at Tencent Cloud's price
      'tencent/hy4-preview', // marked "To Be Discontinued" on the price page
      'tencent/hy-mt-1.5', // translation-only
    ];
    for (const key of excluded) expect(familyOf(key), key).toBeUndefined();
  });

  it('does not treat the GPT-4 generation as reasoning models', () => {
    for (const key of ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini']) {
      const family = matchFamily(key, ALLOWLIST);
      expect(family?.id, key).toBe('openai-gpt-4');
      expect(family?.capabilities.reasoning, key).toBe(false);
    }
  });

  it('leaves out what is not a comparable chat model or is not sold in the open', () => {
    const excluded = [
      'gpt-5.5-cyber', // not on OpenAI's page; gpt-5.5-cyber-preview is the priced one (coverage-ignore)
      'claude-mythos-5', // limited availability
      'gpt-4.1-nano', // retired in the feed while the page still lists it
      'gpt-4o-2024-08-06', // dated snapshot
      'gpt-4o-search-preview',
      'ft:gpt-4o-2024-08-06', // a fine-tune, not a base model
      'gemini/gemini-2.5-pro-preview-tts',
      'gemini/gemini-4-argon-latest',
      'xai/grok-build-latest',
      'xai/grok-code-fast',
      'zai/glm-4.5v',
      'zai/glm-4.5-flash', // free: no cost to compare
      'dashscope/glm-5.2', // another lab's model hosted by Alibaba
      'azure_ai/gpt-4.1', // somebody else's copy
    ];
    for (const key of excluded) expect(familyOf(key), key).toBeUndefined();
  });

  it('captures the first-party models a coverage check found missing on 2026-10-29', () => {
    expect(familyOf('gpt-5.5-pro')).toBe('openai-gpt');
    expect(familyOf('gpt-5.2-pro')).toBe('openai-gpt');
    expect(familyOf('mistral/codestral-2508')).toBe('mistral');
    expect(familyOf('moonshot/kimi-k3.1-pro')).toBe('moonshot-kimi');
    expect(familyOf('moonshot/kimi-k2.7-code')).toBe('moonshot-kimi');
    expect(familyOf('dashscope/qwen3.8-flash')).toBe('alibaba-qwen');
    expect(familyOf('dashscope/qwen3.8-omni-flash')).toBe('alibaba-qwen');
    expect(familyOf('command-r-plus-08-2024')).toBe('cohere-command');
    expect(familyOf('amazon.nova-micro-v1:0')).toBe('amazon-nova');
    // Still out: the codex variants, a floating alias, and a dated snapshot.
    expect(familyOf('gpt-5.2-codex')).toBeUndefined();
    expect(familyOf('mistral/codestral-latest')).toBeUndefined();
    expect(familyOf('gpt-5.5-pro-2026-04-23')).toBeUndefined();
  });

  it('captures Amazon Ergo through its global cross-Region row only (added 2026-12-02)', () => {
    // Bedrock sells Ergo only through cross-Region profiles; there is no plain
    // amazon.ergo-1.0 row. Global is Amazon's headline price; the US-only
    // profile is the same model at +10%, so capturing it would list Ergo twice.
    expect(familyOf('global.amazon.ergo-1.0')).toBe('amazon-ergo');
    expect(familyOf('global.amazon.ergo-2')).toBe('amazon-ergo');
    expect(familyOf('us.amazon.ergo-1.0')).toBeUndefined();
    expect(familyOf('global.amazon.nova-2-lite-v1:0')).toBeUndefined();
  });

  it('keeps the established families matching what they always matched', () => {
    expect(familyOf('claude-opus-5-5')).toBe('anthropic-claude');
    expect(familyOf('gpt-5.6-sol')).toBe('openai-gpt');
    expect(familyOf('o3-mini')).toBe('openai-gpt');
    expect(familyOf('gemini/gemini-3.8-flash')).toBe('google-gemini');
    expect(familyOf('moonshot/kimi-k3')).toBe('moonshot-kimi');
    expect(familyOf('xai/grok-4.20')).toBe('xai-grok');
    expect(familyOf('dashscope/qwen3.7-max')).toBe('alibaba-qwen');
  });

  it('counts Claude 4.7 and later with the denser ratio Anthropic describes, and earlier models without it', () => {
    const ratio = (key: string) => {
      const tokenizer = ALLOWLIST.families.find((family) => family.id === familyOf(key))!.tokenizer;
      return tokenizer.kind === 'approx' ? tokenizer.charsPerToken : null;
    };
    const older = [
      'claude-opus-4-1',
      'claude-opus-4-6',
      'claude-sonnet-4-5',
      'claude-sonnet-4-6',
      'claude-haiku-4-5',
    ];
    const newer = [
      'claude-opus-4-7',
      'claude-opus-4-8',
      'claude-sonnet-5',
      'claude-haiku-5-5',
      'claude-fable-5',
    ];
    // "approximately 30% more tokens for the same text", Anthropic's pricing page, read 2026-12-29.
    for (const key of older) expect(ratio(key), key).toBe(3.6);
    for (const key of [...newer, 'claude-opus-6']) expect(3.6 / ratio(key)!, key).toBeCloseTo(1.3, 1);
  });

  it('gives every declared provider exactly one maker rule, built on one of its own families', () => {
    const makers = ALLOWLIST.makers ?? [];
    expect(makers.map((maker) => maker.providerId).sort()).toEqual(
      ALLOWLIST.providers.map((provider) => provider.id).sort(),
    );
    for (const maker of makers) {
      const base = ALLOWLIST.families.find((family) => family.id === maker.defaultsFrom);
      expect(base?.providerId, maker.providerId).toBe(maker.providerId);
    }
  });

  it('captures a model sold under a new product name through its vendor rule (since 2026-12-02)', () => {
    expect(familyOf('dashscope/qwen5-max')).toBe('alibaba-auto');
    expect(familyOf('global.amazon.titan-3')).toBe('amazon-auto');
    expect(familyOf('meta/muse-blaze-2.0')).toBe('meta-auto');
    expect(familyOf('mistral/devstral-3-2701')).toBe('mistral-auto');
    expect(familyOf('moonshot/kimi-linear-2')).toBe('moonshot-auto');
    expect(familyOf('azure_ai/MAI-Voice-3')).toBe('microsoft-auto');
    // A named family still takes what it took before.
    expect(familyOf('xai/grok-6')).toBe('xai-grok');
    expect(familyOf('claude-opus-6')).toBe('anthropic-claude');
  });

  it('captures a speed version sold under its own model name (widened 2026-12-03)', () => {
    expect(familyOf('moonshot/kimi-k4-highspeed')).toBe('moonshot-auto');
    expect(familyOf('moonshot/kimi-k3.1-pro-highspeed')).toBe('moonshot-auto');
    expect(familyOf('minimax/MiniMax-M5-lightning')).toBe('minimax-auto');
    // A priority service tier on the same model name stays out.
    expect(familyOf('moonshot/kimi-k4-priority')).toBeUndefined();
  });

  it('admits the nine models decided in when the start line was drawn', () => {
    for (const key of [
      'dashscope/qwen4-max',
      'amazon.nova-premier-v1:0',
      'zai/glm-5v-turbo',
      'minimax/MiniMax-M3.1-Flash',
      'mistral/mistral-small-2603',
      'meta/muse-ember-1.0',
      'mistral/ministral-3-3b-2512',
      'mistral/ministral-3-8b-2512',
      'mistral/ministral-3-14b-2512',
    ]) {
      expect(familyOf(key), key).toMatch(/-auto$/);
    }
  });

  it('never captures a row decided at the start line', () => {
    const line = readStartLine(ROOT);
    expect(line.feedKeys.length).toBeGreaterThan(0);
    for (const key of line.feedKeys) expect(familyOf(key), key).toBeUndefined();
  });

  it("captures OpenAI's Specialized models, including ones not yet released (owner decision 2026-12-17)", () => {
    for (const key of ['gpt-rosalind-research', 'gpt-7-cyber', 'gpt-7-luna-healthcare', 'gpt-7-astra-law']) {
      expect(familyOf(key), key).toBeDefined();
    }
  });

  it('keeps priority tiers, snapshots, non-chat products and other labs out of vendor-wide capture', () => {
    for (const key of [
      'ft:gpt-6-sol', // a fine-tune
      'moonshot/kimi-k4-priority', // a priority service tier on the same model
      'xai/grok-5-0309', // a dated snapshot
      'gpt-7-2027-01-15', // a dated snapshot
      'gemini/gemini-5-flash-preview-tts', // speech
      'dashscope/qwen5-image', // image generation
      'gemini/gemini-omni-2-flash', // video generation (coverage-ignore)
      'meta/muse-ember-2.0-contributor', // discount for training on your data
      'us.amazon.ergo-2', // the US-only copy of a global row
      'mistral/zai-glm-6', // another lab hosted by Mistral
      'dashscope/deepseek-v5', // another lab hosted by Alibaba
      'claude-mythos-6', // limited availability
      'gpt-7-codex', // a product-specific agent model
    ]) {
      expect(familyOf(key), key).toBeUndefined();
    }
  });
});
