/**
 * Question-and-answer sections for the generated pages, and the FAQPage markup
 * that describes them.
 *
 * Every answer is assembled from data the page already holds, so it cannot
 * drift from the page's own figures, and it is plain text, so the sentence a
 * visitor reads is exactly the sentence the markup carries. Search engines
 * treat markup that says something the page does not as a defect; one string,
 * rendered twice, rules that out.
 *
 * What this is for, plainly: a reader who arrives with a question ("how much
 * does it cost to run?", "is there a free tier?") finds the answer in the
 * words they asked it in, and software that reads the page gets the same
 * question-and-answer pairs without scraping. Google now shows FAQ rich
 * results only for a small set of authoritative sites, so none is promised for
 * these pages; the markup is accurate either way and costs nothing to keep.
 *
 * Nothing here is invented. A question is asked only when the data to answer
 * it exists: no history, no "has the price changed" question; no free-tier
 * record, no free-tier question.
 */
import { formatContext, formatDay, formatMoney } from '../engine/format';
import { optionRates } from '../pricing/options';
import type { Pricing } from '../pricing/types';
import { isVendorChecked } from '../pricing/provenance';
import { Catalog } from '../pricing/catalog';
import { untilPromoEnds } from '../pricing/promo';
import type { PriceHistory } from '../pricing/history';
import type { FreeTierRecord, FreeTierVerdict } from '../free-tiers/types';
import type { ComparisonPage, ModelPage, ProviderPage } from './pages';
import { ratePhrase } from './figures';
import { cachingBasis } from './price-cards';
import type { FreeTierPage } from './free-tier-pages';
import { claudeRequestCost, type ClaudeUsage } from '../claude-cost';
import type { ClaudeCalculatorInput } from './claude-calculator-page';
import type { ChangesPageInput } from './changes-page';
import { modelHistory } from './price-history-view';

export interface Faq {
  question: string;
  /** Plain text. The page escapes it for display; the markup carries it as is. */
  answer: string;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export interface ModelFaqInput {
  /** What the model's prices are sourced from, as the page's "source of record". */
  sourceLabel: string;
  history?: PriceHistory;
}

/** A vendor that bills by the hour: which hours the quoted price is for, and the other one. */
function timeOfDay(pricing: Pricing): string {
  if (pricing.ratesApply === undefined) return '';
  const others = (pricing.rateOptions ?? [])
    .filter((option) => option.applies === 'all')
    .map((option) => {
      const rates = optionRates(pricing, option);
      return ` ${option.label} it costs ${ratePhrase(rates.input!)} in and ${ratePhrase(rates.output!)} out.`;
    });
  return ` Those are ${pricing.ratesApply.charAt(0).toLowerCase()}${pricing.ratesApply.slice(1)}.${others.join('')}`;
}

export function modelFaq(page: ModelPage, input: ModelFaqInput): Faq[] {
  const { model, effective } = page;
  const name = model.displayName;
  const faqs: Faq[] = [];

  const promo = page.promotional
    ? ` These are promotional rates, in force until ${model.pricing.intro ? formatDay(model.pricing.intro.until) : 'the promotion ends'}; from the next day the standard rates of ${ratePhrase(model.pricing.input)} in and ${ratePhrase(model.pricing.output)} out apply.`
    : '';
  faqs.push({
    question: `How much does ${name} cost?`,
    answer: `${name} costs ${ratePhrase(effective.input)} per 1M input tokens and ${ratePhrase(effective.output)} per 1M output tokens at the standard tier, ${isVendorChecked(model.provenance) ? 'as last checked against' : 'as seen in'} ${input.sourceLabel} on ${model.provenance.lastVerified}.${promo}${timeOfDay(effective)}`,
  });

  if (page.examples.length > 0) {
    const parts = page.examples.map(
      (example) => `${formatMoney(example.perMonth)} for a ${example.profile.label.toLowerCase()}`,
    );
    const promoted = page.examples.flatMap((example) => (example.promo ? [example.promo] : []));
    const after =
      promoted.length > 0
        ? ` That is at the promotional price, which ends on ${formatDay(promoted[0]!.until)}; after it the same workloads cost about ${list(promoted.map((promo) => formatMoney(promo.perMonthAfter)))}.`
        : '';
    faqs.push({
      question: `How much does ${name} cost to run for a month?`,
      answer: `On PromptSpend's three standard workloads, ${name} costs about ${list(parts)} each month.${after} No prompt caching and no batch discount is assumed, and the same workloads are costed on every model page, so the figures compare directly.`,
    });
  }

  const saved = page.examples.flatMap((example) =>
    typeof example.cached === 'string' ? [] : [{ example, cached: example.cached }],
  );
  if (saved.length > 0 && effective.cachedInput !== undefined) {
    const bills = saved.map(
      ({ example, cached }) =>
        `${formatMoney(cached.perMonth)} instead of ${formatMoney(example.perMonth)} for a ${example.profile.label.toLowerCase()}`,
    );
    faqs.push({
      question: `How much does ${name} cost with prompt caching?`,
      answer: `Input read from the cache costs ${ratePhrase(effective.cachedInput)} per 1M tokens instead of ${ratePhrase(effective.input)}. The monthly bill is about ${list(bills)}. ${cachingBasis([effective])}${effective.cacheWrite === undefined ? '' : ` A cache write costs ${ratePhrase(effective.cacheWrite)} per 1M tokens.`}`,
    });
  }

  if (page.specialty) {
    const group = page.specialty.label.toLowerCase();
    const top = page.alternatives.slice(0, 3).map((alt) => alt.model.displayName);
    faqs.push({
      question: `Is there a cheaper alternative to ${name}?`,
      answer:
        top.length === 0
          ? `${name} is a specialized ${group} model, and no other ${group} model in the catalog is cheaper on a blended rate. PromptSpend never suggests a general-purpose model as a swap for a specialized one.`
          : `${name} is a specialized ${group} model, so only other ${group} models are compared with it: ${list(top)} cost less on a blended rate. PromptSpend never suggests a general-purpose model as a swap for a specialized one.`,
    });
  } else if (page.alternatives.length === 0) {
    faqs.push({
      question: `Is there a cheaper alternative to ${name}?`,
      answer: `No. No current, non-stale model in the catalog is cheaper than ${name} on a blended rate (75% input, 25% output).`,
    });
  } else {
    const top = page.alternatives
      .slice(0, 3)
      .map(
        (alt) =>
          `${alt.model.displayName} (${ratePhrase(alt.effective.input)} in, ${ratePhrase(alt.effective.output)} out${untilPromoEnds(alt.model.pricing, alt.effective)})`,
      );
    faqs.push({
      question: `Is there a cheaper alternative to ${name}?`,
      answer: page.alternativesAreComparable
        ? `Yes. ${list(top)} cost less on a blended rate and carry a capability score at least as high. The score is a rough estimate, not a benchmark, so treat the list as a shortlist.`
        : model.capabilityIndex === undefined
          ? `Yes, though ${name} has no capability score yet, so these are cheaper options rather than like-for-like replacements. Best-scored first, they include ${list(top)}; check that one can do the job before switching.`
          : `Yes, though none is scored as highly. The cheaper options, best-scored first, include ${list(top)}, so trading down is a real trade.`,
    });
  }

  faqs.push({
    question: `How large is the context window of ${name}?`,
    answer: `${name} has a ${formatContext(model.contextWindow)}-token total context window${
      model.maxInput ? `, with a maximum of ${formatContext(model.maxInput)} input tokens per request` : ''
    }${model.maxOutput ? ` and up to ${formatContext(model.maxOutput)} output tokens` : ''}.`,
  });

  if (input.history) {
    const view = modelHistory(input.history, model.id);
    if (view.listedOn !== null) {
      const vendor = view.changes.filter((change) => change.kind === 'price');
      const fixes = view.changes.length - vendor.length;
      const began = `PromptSpend began tracking prices on ${input.history.firstDate}, so earlier changes are not on record.`;
      const last = vendor[vendor.length - 1];
      // Days, not rows: one repricing usually moves several rates at once.
      const days = new Set(vendor.map((change) => change.date)).size;
      faqs.push({
        question: `Has the price of ${name} changed?`,
        answer:
          vendor.length === 0
            ? `No vendor change is on record. PromptSpend has recorded ${name} since ${view.listedOn} and none of its rates has moved${
                fixes > 0
                  ? `, apart from ${plural(fixes, 'correction', 'corrections')} of PromptSpend's own record`
                  : ''
              }. ${began}`
            : `Yes. Since ${view.listedOn}, the vendor has changed its rates on ${plural(days, 'day', 'days')} (${plural(vendor.length, 'rate', 'rates')} in all), most recently on ${last!.date}.${
                fixes > 0
                  ? ` PromptSpend also corrected its own record ${plural(fixes, 'time', 'times')}, which is not a vendor change.`
                  : ''
              } ${began}`,
      });
    }
  }

  faqs.push({
    question: `Where do the prices for ${name} come from?`,
    answer: `They come from ${input.sourceLabel} and were last ${isVendorChecked(model.provenance) ? 'checked' : 'seen there'} on ${model.provenance.lastVerified}${isVendorChecked(model.provenance) ? '' : '; we have not checked them on the vendor’s own page'}. Regional and data-residency premiums, priority tiers, server-side tool fees and negotiated discounts are not included.`,
  });

  return faqs;
}

export function providerFaq(
  page: ProviderPage,
  freeTier: { verdict: FreeTierVerdict; label: string } | undefined,
): Faq[] {
  const name = page.provider.name;
  const faqs: Faq[] = [];
  // Only what the vendor still sells: a retired model keeps its row on the page
  // as a record, but its last price is not one anybody can pay.
  const sold = page.models.filter((entry) => Catalog.isSelectable(entry.model));
  // Cheapest and dearest among the general-purpose models: a specialized one
  // (healthcare, legal, …) is listed on the page but is not a choice this ranks.
  const general = sold.filter((entry) => entry.model.specialty === undefined);
  const models = general.length > 0 ? general : sold;
  if (models.length > 0) {
    const cheapest = models[0]!;
    // Several models can share the top price; naming one of them would read as
    // if the others cost less.
    const top = models[models.length - 1]!;
    const dearest = models.filter(
      (entry) =>
        entry.effective.input === top.effective.input && entry.effective.output === top.effective.output,
    );
    const names = dearest.map((entry) => entry.model.displayName);
    const dearestNames =
      names.length <= 3 ? list(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`;
    const retired = page.models.length - sold.length;
    const priced = `${ratePhrase(cheapest.effective.input)} per 1M input tokens and ${ratePhrase(cheapest.effective.output)} per 1M output tokens${untilPromoEnds(cheapest.model.pricing, cheapest.effective)}`;
    const kind = general.length < sold.length ? ' general-purpose' : '';
    let answer: string;
    if (sold.length === 1) {
      answer = `PromptSpend tracks one ${name} model${retired > 0 ? ' still on sale' : ''}, ${cheapest.model.displayName}, at ${priced}.`;
    } else {
      const count = `PromptSpend tracks ${sold.length} ${name} models on sale${retired > 0 ? ` and keeps the last prices of ${retired} retired ${retired === 1 ? 'one' : 'ones'}` : ''}.`;
      answer =
        dearest.length === models.length
          ? `${count} ${models.length === 2 ? 'Both' : `All ${models.length}`}${kind} models charge the same, at ${priced}.`
          : `${count} The cheapest${kind ? `${kind} model` : ''} on a blended rate is ${cheapest.model.displayName}, at ${priced}; the most expensive ${dearest.length === 1 ? 'is' : 'are'} ${dearestNames}, at ${ratePhrase(top.effective.input)} in and ${ratePhrase(top.effective.output)} out${untilPromoEnds(top.model.pricing, top.effective)}.`;
    }
    faqs.push({ question: `How much do ${name} API models cost?`, answer });
  }
  if (freeTier) {
    faqs.push({
      question: `Does ${name} have a free API tier?`,
      answer: `PromptSpend's verdict is "${freeTier.label}". Its free-tier page gives ${name}'s own wording for each claim, with a link to the page it came from and the date it was read.`,
    });
  }
  if (page.provider.pricingUrl) {
    faqs.push({
      question: `Where do the ${name} prices come from?`,
      answer: `From ${name}'s own pricing page, ${page.provider.pricingUrl}, with each model's check date shown on its page. Prices change without notice, and regional premiums, priority tiers and negotiated discounts are not included.`,
    });
  }
  return faqs;
}

export function comparisonFaq(page: ComparisonPage): Faq[] {
  const left = page.left.displayName;
  const right = page.right.displayName;
  const faqs: Faq[] = [{ question: `Which is cheaper, ${left} or ${right}?`, answer: page.verdict }];

  if (page.rows.length > 0) {
    const parts = page.rows.map((row) => {
      const gap =
        row.cheaper === 'tie'
          ? 'the same on both'
          : `${row.cheaper === 'left' ? left : right} is cheaper by ${formatMoney(row.difference)}`;
      return `${row.profile.label.toLowerCase()}: ${left} ${formatMoney(row.left)}, ${right} ${formatMoney(row.right)} (${gap})`;
    });
    faqs.push({
      question: `How much would ${left} and ${right} cost each month?`,
      answer: `On PromptSpend's standard workloads, per month: ${parts.join('; ')}.${page.promoNotes.map((note) => ` ${note}`).join('')} No prompt caching and no batch discount is assumed.`,
    });
  }

  faqs.push({
    question: `How do ${left} and ${right} differ apart from price?`,
    answer:
      page.differences.length > 0
        ? [...page.differences, page.batch].join(' ')
        : `PromptSpend records no other difference between them: they match on ${list(page.shared)}. ${page.batch}`,
  });
  return faqs;
}

const CARD_ANSWER: Record<FreeTierRecord['card'], (name: string) => string> = {
  yes: (name) => `Yes. According to ${name}'s own pages, starting needs a payment method.`,
  no: (name) => `No. According to ${name}'s own pages, a new account can start without a payment method.`,
  unclear: (name) => `${name}'s own pages do not say clearly, so PromptSpend does not guess.`,
};

const TRAINING_ANSWER: Record<FreeTierRecord['training'], (name: string) => string> = {
  yes: (name) => `Yes. According to ${name}'s own pages, free-tier usage may be used to train its models.`,
  no: (name) => `No. According to ${name}'s own pages, free-tier usage is not used to train its models.`,
  'opt-out': (name) =>
    `Yes by default. According to ${name}'s own pages, free-tier usage may be used to train its models unless you opt out.`,
  unclear: (name) => `${name}'s own pages are not clear on this, so PromptSpend does not guess.`,
};

/**
 * An answer and its note, as one sentence or two. Some notes are written as
 * sentences and some carry on from the answer ("except to prevent abuse"); the
 * second kind printed as "…its models. except to prevent abuse", unfinished.
 */
function withNote(answer: string, note: string | undefined): string {
  if (!note) return answer;
  const ended = /[.!?]$/.test(note) ? note : `${note}.`;
  if (!/^[a-z]/.test(note)) return `${answer} ${ended}`;
  return `${answer.replace(/\.$/, '')}${/^(?:except|not|unless|but)\b/.test(note) ? ',' : ';'} ${ended}`;
}

export function freeTierFaq(page: FreeTierPage): Faq[] {
  const name = page.provider.name;
  const record = page.record;
  const faqs: Faq[] = [
    { question: `Does ${name} offer a free API tier?`, answer: record.answer },
    {
      question: `Does ${name}'s free API tier need a payment method?`,
      answer: CARD_ANSWER[record.card](name),
    },
    {
      question: `Does ${name} train its models on free-tier usage?`,
      answer: withNote(TRAINING_ANSWER[record.training](name), record.trainingNote),
    },
  ];
  if (page.after) {
    faqs.push({
      question: `What does ${name} cost after the free tier?`,
      answer: `${name}'s lowest-priced model on sale today is ${page.after.model.displayName}, at ${ratePhrase(page.after.effective.input)} per million input tokens and ${ratePhrase(page.after.effective.output)} per million output tokens${untilPromoEnds(page.after.model.pricing, page.after.effective)}.`,
    });
  }
  return faqs;
}

/** The Claude calculator's questions, with an example worked from the catalog's own rates. */
export function claudeCalculatorFaq(input: ClaudeCalculatorInput): Faq[] {
  const model = input.selected;
  if (!model) return [];
  const { pricing } = model;
  const faqs: Faq[] = [
    {
      question: 'How much does a Claude token cost?',
      answer: `It depends on the model and the kind of token. ${model.name} costs ${ratePhrase(pricing.input)} per million input tokens and ${ratePhrase(pricing.output)} per million output tokens. The price table on this page has every Claude model's rates.`,
    },
  ];
  const prompt = 10_000;
  const none: ClaudeUsage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, ttl: '5m', batch: false };
  const fresh = claudeRequestCost(pricing, { ...none, input: prompt }).total;
  const write = claudeRequestCost(pricing, { ...none, cacheWrite: prompt }).total;
  const read = claudeRequestCost(pricing, { ...none, cacheRead: prompt }).total;
  if (fresh !== null && write !== null && read !== null) {
    faqs.push({
      question: 'How much does prompt caching save on Claude?',
      answer: `Take a ${prompt.toLocaleString('en-US')}-token prompt on ${model.name}. Sent fresh it costs ${formatMoney(fresh)} each time. With the five-minute cache, the first request pays ${formatMoney(write)} to write it and each later request inside that window pays ${formatMoney(read)} to read it. The reply is billed the same either way.`,
    });
  }
  faqs.push({
    question: 'Is there an official Claude token counter?',
    answer:
      'Yes. Anthropic has a token counting endpoint in its API. It is free to use with an API key, has its own rate limits, and Anthropic describes its result as an estimate too. The count on this page needs no key, but it is rougher: it works from an average number of characters per token.',
  });
  return faqs;
}

/** Provider names with what each gives, as "Google (Gemini Flash …); Cohere (…)". */
function freeOffers(pages: readonly FreeTierPage[]): string {
  return pages.map((page) => `${page.provider.name} (${page.record.whatsFree})`).join('; ');
}

/** The comparison's questions (`/free-tiers/`), each answered from the same records as its tables. */
export function freeTierIndexFaq(pages: readonly FreeTierPage[]): Faq[] {
  const of = (verdict: FreeTierVerdict) => pages.filter((page) => page.record.verdict === verdict);
  const ongoing = of('ongoing');
  const oneTime = of('one-time');
  const usable = [...ongoing, ...oneTime];
  if (usable.length === 0) return [];
  const names = (group: readonly FreeTierPage[]) => list(group.map((page) => page.provider.name));
  const faqs: Faq[] = [];

  if (ongoing.length > 0) {
    faqs.push({
      question: 'Is there a free LLM API?',
      answer: `Yes. Of the ${pages.length} providers checked here, ${ongoing.length} ${ongoing.length === 1 ? 'has' : 'have'} an ongoing free tier: ${freeOffers(ongoing)}.`,
    });
    faqs.push({
      question: 'What is the best free LLM API?',
      answer: `It depends on what you need, and this page does not rank them on quality. To keep going without paying, start with the ongoing free tiers (${names(ongoing)}) and check the limits and whether your prompts may be used for training, both in the table. Each provider’s own page here covers the rest of its terms.`,
    });
  }
  const noCard = usable.filter((page) => page.record.card === 'no');
  if (noCard.length > 0) {
    const unstated = usable.filter((page) => page.record.card === 'unclear');
    faqs.push({
      question: 'Which free LLM APIs do not need a credit card?',
      answer: `${names(noCard)}, going by their own pages.${unstated.length > 0 ? ` ${names(unstated)} ${unstated.length === 1 ? 'does' : 'do'} not say clearly whether a payment method is needed first.` : ''}`,
    });
  }
  faqs.push({
    question: 'How do I get a free LLM API key?',
    answer:
      'Create an account with the provider and make a key in its own console. PromptSpend does not issue keys. Each provider name in the tables opens a page that quotes what that provider says about starting free, with links to the source.',
  });
  return faqs;
}

export function changesFaq(input: ChangesPageInput): Faq[] {
  const t = input.totals;
  // The first day is the starting catalog, not news.
  const days = input.days.filter((day) => day.startedWith === undefined).length;
  return [
    {
      question: 'How often do LLM API prices change?',
      answer: `Since PromptSpend began tracking on ${input.firstDate}, vendors have changed a published rate ${t.repriced} ${t.repriced === 1 ? 'time' : 'times'}, spread over ${t.repricingDays} ${t.repricingDays === 1 ? 'day' : 'days'}. ${days} ${days === 1 ? 'day has' : 'days have'} had any news at all, counting new and removed models. Earlier changes are not on record here.`,
    },
    {
      question: 'What counts as a price change on this page?',
      answer:
        "A price change is a vendor changing a rate it publishes. A correction is PromptSpend's own mistake or its fix, so the figure here changes but the vendor's price did not; corrections are labeled apart so repricing is never overstated. A rate PromptSpend only began recording is not a change to anyone's bill and is left out.",
    },
    {
      question: 'Can I get these price changes as a feed or a file?',
      answer:
        'Yes. The same changes are published as an Atom feed with one entry a day, and every row, with the commit that published it, is in the price-history dataset as CSV and JSON. Neither needs a key or an account.',
    },
  ];
}

export function tokenCounterFaq(): Faq[] {
  return [
    {
      question: 'How many tokens is my text?',
      answer:
        'Paste it into the counter above. It shows the token count for the model you pick, and the same text on every model in the catalog, because each family has its own tokenizer.',
    },
    {
      question: 'Does my text leave my device?',
      answer:
        'No. The counting runs in your browser. The page sends your text nowhere, keeps it in no storage and puts none of it in the address. The only file it fetches is the tokenizer itself, from this site, the first time an OpenAI-family model needs it. Microsoft Clarity, which records visits, leaves the box out; a daily test checks that, and the privacy page explains it.',
    },
    {
      question: 'Are the token counts exact?',
      answer:
        "For OpenAI-family models the real tokenizer runs in your browser, so the count is exact for the text you pasted. For other families the vendor's tokenizer is not available in a browser, so the count is an estimate from a calibrated characters-per-token ratio and is labeled as one. Neither includes the message framing, tool definitions or images a real request also bills.",
    },
    {
      question: 'How much will this text cost?',
      answer:
        "The counter shows the cost of sending the text as input at the model's current rate. The reply is billed separately as output tokens, usually at a higher rate, and cached input, batch discounts, long-context tiers and tool fees are not included. The calculator on the home page includes them.",
    },
  ];
}

/**
 * The site-wide questions page (`/faq/`).
 *
 * Written after an outside audit (December 2026) asked for one place that
 * answers the objections a careful buyer raises: how the estimate treats
 * caching, batch discounts and reasoning tokens, and whether a pasted prompt
 * leaves the browser. Each answer restates what the code does, so a change to
 * the engine's defaults (`packages/core/src/engine/cost.ts`) or to the
 * estimator's controls (`EstimateView.tsx`) means a change here too;
 * `faq.test.ts` pins the figures that would drift.
 */
export function siteFaq(): Faq[] {
  return [
    {
      question: 'What is PromptSpend?',
      answer:
        'A free calculator and reference for what large language model (LLM) APIs cost. You describe a workload or paste a real prompt, pick up to four models, and see each bill side by side at your scale. It is open source under the MIT license, needs no account and shows no ads.',
    },
    {
      question: 'Where do the prices come from?',
      answer:
        "From the vendor's own pricing page wherever one can be read, and otherwise from the LiteLLM community price list, labeled as feed-sourced. OpenRouter is used only as a cross-check: it can raise a flag but never changes a number. Every price names its source and the date it was last confirmed.",
    },
    {
      question: 'How often are prices checked?',
      answer:
        "Every morning. A scheduled job re-reads the sources and a separate check re-reads each vendor's pricing page. If a source goes missing the job publishes nothing rather than a partial list, and when two sources disagree the price is marked as disputed instead of being quietly resolved.",
    },
    {
      question: 'Does the estimate include prompt caching?',
      answer: `Not unless you switch it on. Caching is off by default, because it depends on how your app is built, not on the model. Two questions switch it on: whether each turn reuses the conversation so far, and whether conversations share a system prompt. The estimate then works through every turn. What the model has seen before is billed at the provider's published cached rate, and what is new on each turn at its published write rate, in place of the input rate. Requests shorter than the vendor will cache are billed in full, and a model with no published cached rate is billed at the full input rate. Separate cache storage charges are named in the results but not added, because they depend on how long you keep the cache.`,
    },
    {
      question: 'Does it apply batch API discounts?',
      answer:
        "Only if you ask. Open the line that starts with Assuming, under the caching questions and say each answer can wait 24 hours. That applies each provider's published batch discount, typically about 50% off. Where we have no batch rate on file for a model, or its vendor offers none, full rates are used and the results say which.",
    },
    {
      question: 'How are reasoning tokens counted?',
      answer:
        "Thinking models bill their hidden reasoning as output tokens. The reasoning-token multiplier, one of those same assumptions, bills output at 1x to 5x the visible answer to model that; it starts at 1x, meaning no hidden reasoning. The same total is checked against the model's context window and output limit, so the results warn you when a response could not actually run.",
    },
    {
      question: 'What about long prompts and multi-turn conversations?',
      answer:
        "Each turn of a conversation re-sends the history before it, so cost compounds with every turn, and the estimate prices each turn separately. A turn whose input passes a model's long-context threshold is billed at that model's long-context rates, and the results say how many turns did. Where a model publishes no long-context tier, very large requests carry a note that the real bill may be higher.",
    },
    {
      question: 'Are the token counts exact?',
      answer:
        "For OpenAI-family models the real tokenizer runs in your browser, so a pasted prompt's count is exact. For other families the vendor's tokenizer is not available in a browser, so the count is an estimate from a calibrated characters-per-token ratio and is labeled as one.",
    },
    {
      question: 'Does my prompt leave my device?',
      answer:
        'No. Pasted text is processed in your browser and is not sent, stored, or put in the page address. The address carries only your model choices and numeric workload values, so a link can recreate the estimate. The website does count visits with analytics and advertising tags from Google, Microsoft, Meta, LinkedIn and Ahrefs, and those five receive that address. The privacy page lists what each one gets and how to block it.',
    },
    {
      question: 'Do promotional prices count?',
      answer:
        'Yes, until they end. A dated introductory price is used while it is in force and the standard rate is shown beside it; after the end date the standard rate applies on its own. The results say when a promotional price was used.',
    },
    {
      question: 'What if a price is wrong?',
      answer:
        'Tell us through the support page, with the model and the page that shows the right price. Corrections are logged in public on the corrections page and labeled apart from real vendor price changes on the price changes page.',
    },
  ];
}
