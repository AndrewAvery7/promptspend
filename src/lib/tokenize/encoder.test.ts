import { expect, it, vi } from 'vitest';

it('tries a vocabulary again after a download that failed', async () => {
  let online = false;
  vi.doMock('js-tiktoken/ranks/cl100k_base', () => {
    if (!online) throw new Error('offline');
    return { default: { pat_str: '.', bpe_ranks: '! 0 YQ==' } };
  });
  const { loadEncoder } = await import('./encoder');
  expect(await loadEncoder('cl100k_base')).toBeNull();
  online = true;
  expect((await loadEncoder('cl100k_base'))?.count('aaa')).toBe(3);
});
