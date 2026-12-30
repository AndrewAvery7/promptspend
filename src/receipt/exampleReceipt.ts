import { conversationCost, effectivePricing } from '@/lib/engine/cost';
import { formatListPrice, formatMoney } from '@/lib/engine/format';
import { EXAMPLE_CHAT, EXAMPLE_MODEL, exampleShareReceipt } from '@promptspend/core';
import type { Catalog } from '@/lib/pricing/catalog';
import type { ShareReceiptData } from './shareReceipt';

/** The receipt on the page before anybody has made one of their own. Words, ready to print. */
export interface ExampleReceipt {
  model: string;
  input: string;
  inputWork: string;
  output: string;
  outputWork: string;
  total: string;
  /** The same chat as the share card below the video prints it. */
  share: ShareReceiptData;
}

/**
 * A six-turn support chat, priced from the price list. Every figure is worked
 * out here, so the example can never quote a rate the site has since changed.
 * Null when either model has left the list, and the receipt says so instead.
 */
export function exampleReceipt(catalog: Catalog, asOf: Date): ExampleReceipt | null {
  const model = catalog.get(EXAMPLE_MODEL);
  const share = exampleShareReceipt(catalog, asOf);
  if (!model || !share) return null;
  const cost = conversationCost(model, EXAMPLE_CHAT, { asOf });
  const price = effectivePricing(model.pricing, asOf);
  return {
    model: model.displayName,
    input: formatMoney(cost.inputCost),
    inputWork: `${count(cost.inputTokens)} tokens × ${perMillion(price.input)} per 1M`,
    output: formatMoney(cost.outputCost),
    outputWork: `${count(cost.outputTokens)} tokens × ${perMillion(price.output)} per 1M`,
    total: formatMoney(cost.total),
    share,
  };
}

const count = (tokens: number) => Math.round(tokens).toLocaleString('en-US');

function perMillion(rate: number): string {
  const price = formatListPrice(rate);
  return price.includes('.') ? price : `${price}.00`;
}
