/**
 * The script of `/claude-token-cost-calculator/`.
 *
 * The page is drawn at build time with every rate and the answer for its
 * opening numbers; this redraws the answers as the numbers change. Everything
 * runs in the visitor's browser: pasted text is counted here, sent nowhere,
 * stored nowhere and never put in the address bar.
 */
import { claudeRequestCost, NO_RATE, type ClaudeUsage } from '@/lib/claude-cost';
import { formatMoney } from '@/lib/engine/format';
import type { Pricing, TokenizerSpec } from '@/lib/pricing/types';
import {
  characterMix,
  estimateFromMix,
  KIND_WORDS,
  textKind,
} from '../../packages/core/src/tokenize/estimate';

/** A typed count as a whole number of tokens; anything unreadable is zero. */
export function countOf(value: string): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000_000) : 0;
}

export function initClaudeCalculator(doc: Document = document): void {
  const form = doc.getElementById('cc-form');
  if (!form) return;
  const el = <T extends HTMLElement>(id: string): T => doc.getElementById(id) as T;
  const model = el<HTMLSelectElement>('cc-model');
  const text = el<HTMLTextAreaElement>('cc-text');
  const input = el<HTMLInputElement>('cc-input');
  const rows = [...doc.querySelectorAll<HTMLElement>('tr[data-pricing]')];
  const pricingOf = (node: HTMLElement): Pricing => JSON.parse(node.dataset.pricing ?? '{}') as Pricing;
  const money = (value: number | null): string => (value === null ? NO_RATE : formatMoney(value));

  function update(): void {
    const option = model.selectedOptions[0];
    if (!option) return;
    const usage: ClaudeUsage = {
      input: countOf(input.value),
      cacheWrite: countOf(el<HTMLInputElement>('cc-write').value),
      cacheRead: countOf(el<HTMLInputElement>('cc-read').value),
      output: countOf(el<HTMLInputElement>('cc-output').value),
      ttl: el<HTMLSelectElement>('cc-ttl').value === '1h' ? '1h' : '5m',
      batch: el<HTMLSelectElement>('cc-mode').value === 'batch',
    };
    const requests = countOf(el<HTMLInputElement>('cc-requests').value);
    const times = (value: number | null): number | null => (value === null ? null : value * requests);

    const cost = claudeRequestCost(pricingOf(option), usage);
    el('cc-total').textContent = money(cost.total);
    el('cc-monthly').textContent = money(times(cost.total));
    el('cc-cost-input').textContent = money(cost.input);
    el('cc-cost-write').textContent = money(cost.cacheWrite);
    el('cc-cost-read').textContent = money(cost.cacheRead);
    el('cc-cost-output').textContent = money(cost.output);
    el('cc-note').textContent =
      cost.missing.length > 0
        ? `Our price data has no ${cost.missing.join(' or ')} for ${option.textContent}, so there is no total. Change that input or pick another model.`
        : cost.longContext
          ? 'This prompt is long enough for the higher long-context rates, which apply to the whole request.'
          : '';
    for (const row of rows) {
      const { total } = claudeRequestCost(pricingOf(row), usage);
      row.querySelector('.cc-row-one')!.textContent = money(total);
      row.querySelector('.cc-row-month')!.textContent = money(times(total));
    }
  }

  function countText(): void {
    const spec = model.selectedOptions[0]?.dataset.tokenizer;
    if (!spec) return;
    const tokenizer = JSON.parse(spec) as TokenizerSpec;
    const mix = characterMix(text.value);
    const tokens = estimateFromMix(mix, tokenizer);
    const kind = textKind(mix, tokenizer);
    el('cc-tokens').textContent =
      text.value === ''
        ? 'No text pasted.'
        : `About ${tokens.toLocaleString('en-US')} tokens (an estimate${kind ? `, read as ${KIND_WORDS[kind]}` : ''}), used as the fresh input below.`;
    if (text.value !== '') input.value = String(tokens);
    update();
  }

  form.addEventListener('input', (event) => {
    if (event.target !== text) update();
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  text.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(countText, 150);
  });
  el('cc-needs-js').remove();
  // A browser can restore typed numbers after a reload; answer those, not the defaults.
  update();
}

if (typeof document !== 'undefined') initClaudeCalculator();
