/**
 * Texts with their known o200k_base counts, from the tokenizer the website
 * uses. Every place that says "exact" is held to them: the shared counter's
 * tests, the website's tests, and each phone, which counts them once before it
 * shows its first exact number.
 */
export const O200K_GOLDEN: readonly { name: string; text: string; tokens: number }[] = [
  {
    name: 'English',
    text: "You are a support agent. Answer in two or three short sentences, and don't guess: if the order number is missing, ask for it before you do anything else.",
    tokens: 34,
  },
  {
    name: 'code',
    text: 'export function total(rows: Row[]): number {\n  return rows.reduce((sum, row) => sum + row.price * 1_000, 0); // USD\n}\n',
    tokens: 36,
  },
  {
    name: 'table',
    text: '| model | in | out |\n| --- | ---: | ---: |\n| a-4.1 | 2.50 | 10.00 |\n',
    tokens: 33,
  },
  {
    name: 'Chinese and Japanese',
    text: '请用两句话总结这份合同。東京は夜の七時、天気は晴れです。',
    tokens: 23,
  },
  {
    name: 'accents and other scripts',
    text: 'Señor Müller — naïve façade; Привет, мир! مرحبا بالعالم 안녕하세요',
    tokens: 20,
  },
  { name: 'emoji', text: 'Shipped 🎉👩‍👩‍👧‍👦🇺🇸 ✅', tokens: 20 },
  { name: 'spaces', text: '  indented\r\n\r\n\t\ttabs   and   gaps \n \n', tokens: 12 },
  { name: 'one long word', text: 'GATTACA'.repeat(30), tokens: 90 },
];
