import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '@/lib/pricing/types';
import type { CountReply, CountRequest } from './background';

const GPT = { tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' } } as unknown as Model;
const CLAUDE = {
  tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5, note: 'ratio' },
} as unknown as Model;

class FakeWorker {
  static all: FakeWorker[] = [];
  requests: CountRequest[] = [];
  terminated = false;
  private listeners: Record<string, ((event: unknown) => void)[]> = {};
  constructor() {
    FakeWorker.all.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    (this.listeners[type] ??= []).push(listener);
  }
  postMessage(request: CountRequest): void {
    this.requests.push(request);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(message: CountReply): void {
    for (const listener of this.listeners.message ?? []) listener({ data: message });
  }
  fail(): void {
    for (const listener of this.listeners.error ?? []) listener({});
  }
}

describe('countTokens in the background', () => {
  let countTokens: typeof import('./background').countTokens;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    ({ countTokens } = await import('./background'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives the worker’s count, labeled exact', async () => {
    const count = countTokens('hello', GPT);
    const worker = FakeWorker.all[0]!;
    const { id } = worker.requests[0]!;
    worker.reply({ id, state: 'counting' });
    worker.reply({ id, state: 'done', tokens: 7 });
    expect(await count).toMatchObject({ tokens: 7, method: 'exact' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(worker.terminated).toBe(false);
  });

  it('starts no worker for a model that has only a ratio', async () => {
    expect(await countTokens('a'.repeat(40), CLAUDE)).toMatchObject({ tokens: 10, method: 'estimate' });
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('gives up on a count that takes too long, says so, and starts afresh for the next', async () => {
    const slow = countTokens('x'.repeat(38), GPT);
    const worker = FakeWorker.all[0]!;
    // A slow download is not a slow count: nothing is given up yet.
    await vi.advanceTimersByTimeAsync(60_000);
    worker.reply({ id: worker.requests[0]!.id, state: 'counting' });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await slow).toMatchObject({
      tokens: 10,
      method: 'estimate',
      note: expect.stringContaining('too long'),
    });
    expect(worker.terminated).toBe(true);

    const next = countTokens('hello', GPT);
    const second = FakeWorker.all[1]!;
    second.reply({ id: second.requests[0]!.id, state: 'done', tokens: 1 });
    expect(await next).toMatchObject({ tokens: 1, method: 'exact' });
  });

  it('falls back to a labeled estimate when the vocabulary or the worker cannot load', async () => {
    const missing = countTokens('hello there', GPT);
    const worker = FakeWorker.all[0]!;
    worker.reply({ id: worker.requests[0]!.id, state: 'unavailable' });
    expect(await missing).toMatchObject({
      method: 'estimate',
      note: expect.stringContaining('could not be loaded'),
    });

    const broken = countTokens('hello there', GPT);
    worker.fail();
    expect(await broken).toMatchObject({ method: 'estimate' });
  });

  it('still answers where there are no workers at all', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(await countTokens('hello there', GPT)).toMatchObject({ method: 'estimate' });
  });
});
