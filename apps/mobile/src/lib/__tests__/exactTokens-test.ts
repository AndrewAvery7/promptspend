import { renderHook, waitFor } from '@testing-library/react-native';
import { type Model } from '@promptspend/core';
import { hasExactTokenizer } from '@promptspend/core/tokenize/exact';
import { O200K_GOLDEN } from '@promptspend/core/tokenize/golden';

import { COUNT_AFTER_MS, countExactly, useExactTokens } from '@/lib/exactTokens';
import {
  createDefaultPromptInputs,
  isExactCount,
  promptFieldTokens,
  withExactTokens,
} from '@/lib/promptInput';

// Opening the token list takes a second or two, longer on a busy machine.
jest.setTimeout(60_000);

const openAi = { tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' } } as Model;
const older = { tokenizer: { kind: 'tiktoken', encoding: 'cl100k_base' } } as Model;
const other = { tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 } } as Model;

test.each(O200K_GOLDEN)('counts the $name sample as the website does', async ({ text, tokens }) => {
  expect(await countExactly(text)).toBe(tokens);
});

test('an exact count reaches OpenAI models only, and only for the text it was made from', () => {
  const typed = { ...createDefaultPromptInputs(), user: { mode: 'text' as const, text: 'hello there' } };
  const ready = withExactTokens(typed, new Map([['hello there', 2]]));
  expect(promptFieldTokens(ready.user, 0, openAi)).toBe(2);
  expect(isExactCount(ready.user, openAi)).toBe(true);
  expect(promptFieldTokens(ready.user, 0, other)).toBe(3);
  expect(isExactCount(ready.user, other)).toBe(false);
  expect(hasExactTokenizer(older.tokenizer)).toBe(false);

  const edited = withExactTokens(
    { ...typed, user: { mode: 'text', text: 'hello there!' } },
    new Map([['hello there', 2]]),
  );
  expect(isExactCount(edited.user, openAi)).toBe(false);
  const outOfTime = withExactTokens(typed, new Map([['hello there', null]]));
  expect(isExactCount(outOfTime.user, openAi)).toBe(false);
});

test('counts after typing pauses, and not at all when no OpenAI model is on screen', async () => {
  const texts = ['The quick brown fox', ''];
  const idle = await renderHook(() => useExactTokens(texts, false));
  const view = await renderHook(() => useExactTokens(texts, true));
  expect(view.result.current.size).toBe(0);
  await waitFor(() => expect(view.result.current.get(texts[0]!)).toBe(4), { timeout: 50_000 });
  await new Promise((resolve) => setTimeout(resolve, COUNT_AFTER_MS));
  expect(idle.result.current.size).toBe(0);
});
