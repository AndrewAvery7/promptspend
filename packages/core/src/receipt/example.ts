import { formatMoney } from '../engine/format';
import { conversationCost } from '../engine/cost';
import type { Catalog } from '../pricing/catalog';
import type { ShareReceiptData } from './share';

/** The calculator's own support chat: instructions, question, answer, six turns. */
export const EXAMPLE_CHAT = { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 };
export const EXAMPLE_MODEL = 'claude-opus-5-6';
export const EXAMPLE_CHEAPER_MODEL = 'claude-haiku-5-5';

/**
 * The receipt the website and the app show before anybody has made one of their
 * own. Every figure is worked out from the price list, so it can never quote a
 * rate that has since changed. Null when either model has left the list.
 */
export function exampleShareReceipt(catalog: Catalog, asOf: Date): ShareReceiptData | null {
  const model = catalog.get(EXAMPLE_MODEL);
  const cheaper = catalog.get(EXAMPLE_CHEAPER_MODEL);
  if (!model || !cheaper) return null;
  const cost = conversationCost(model, EXAMPLE_CHAT, { asOf });
  const cheaperTotal = conversationCost(cheaper, EXAMPLE_CHAT, { asOf }).total;
  const tokens = Math.round(cost.inputTokens + cost.outputTokens).toLocaleString('en-US');
  return {
    conversation: 'A six-turn support chat',
    estimatedTokens: `${tokens}, input and output`,
    currentModel: model.displayName,
    estimatedCost: formatMoney(cost.total),
    alternativeModel: cheaper.displayName,
    alternativeCost: formatMoney(cheaperTotal),
    priceDifference: `${Number((cost.total / cheaperTotal).toFixed(1))}× cheaper`,
    note: 'Estimate, not invoice. A lower price does not prove equal quality.',
  };
}
