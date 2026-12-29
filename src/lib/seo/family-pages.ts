/**
 * `/models/gpt-5-6/`: one page for a family's plain name.
 *
 * Vendors sell a family as three or four models and also accept the bare name,
 * which routes to one of them. People search for the bare name, and it used to
 * be a page-not-found. A page is built only where the catalog holds that bare
 * name as a routing alias and at least three general-purpose models carry it,
 * so nothing here is a guess about what a name means or whether it is used.
 *
 * Aliases still get no model page of their own: this one lists the family and
 * sends the reader to the members.
 */
import { formatMoney } from '../engine/format';
import { untilPromoEnds } from '../pricing/promo';
import type { Faq } from './faq';
import { rateFigure, ratePhrase } from './figures';
import { fitDescription, type ModelPage, type PageSet } from './pages';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  faqLd,
  faqSection,
  href,
  layout,
  type Crumb,
  type RenderContext,
} from './render';
import { modelSlug } from './slug';

/** The fewest models a family needs before a page about it says more than one model's page does. */
const MIN_MEMBERS = 3;
/** The workload whose monthly bill the table shows, from `WORKLOAD_PROFILES`. */
const BILLED = 'coding-agent';

export interface FamilyPage {
  path: string;
  /** "GPT-5.6". */
  name: string;
  /** The id a caller sends: `gpt-5.6`. */
  alias: string;
  title: string;
  description: string;
  heading: string;
  /** The answer: what the bare name is billed as, and at what price. */
  answer: string;
  /** The model the bare name routes to. */
  target: ModelPage;
  /** Every general-purpose model of the family, dearest first, retired ones included. */
  members: ModelPage[];
  lastmod: string;
}

function rates(page: ModelPage): string {
  return `${ratePhrase(page.effective.input)} per 1M input tokens and ${ratePhrase(page.effective.output)} per 1M output tokens${untilPromoEnds(page.model.pricing, page.effective)}`;
}

export function buildFamilyPages(set: PageSet): FamilyPage[] {
  const taken = new Set(set.models.map((page) => page.path));
  return set.models.flatMap((target) =>
    target.aliases.flatMap((alias) => {
      const members = set.models
        // Retired members stay, marked, so a family never drops below the
        // minimum and takes its published address down with it.
        .filter((page) => page.id.startsWith(`${alias.id}-`) && page.model.specialty === undefined)
        .sort((a, b) => b.effective.output - a.effective.output || a.id.localeCompare(b.id));
      const path = `/models/${modelSlug(alias.id)}/`;
      if (members.length < MIN_MEMBERS || !members.includes(target) || taken.has(path)) return [];
      // "GPT-5.6 (routes to Sol)" is the catalog's label for the alias.
      const name = alias.displayName.replace(/\s*\(.*\)$/, '');
      const names = members.map((page) => page.model.displayName.replace(`${name} `, ''));
      const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      return [
        {
          path,
          name,
          alias: alias.id,
          title: `${name} pricing: ${list}`,
          description: fitDescription([
            `${name} costs ${rates(target)}: the plain name is billed as ${target.model.displayName}. ${list}, side by side.`,
            `The plain name ${name} is billed as ${target.model.displayName}. Prices for ${list}, side by side.`,
          ]),
          heading: `${name} pricing`,
          answer: `${name} costs ${rates(target)}: a request for plain ${alias.id} is billed as ${target.model.displayName}.`,
          target,
          members,
          lastmod: members.map((page) => page.lastmod).reduce((a, b) => (b > a ? b : a)),
        },
      ];
    }),
  );
}

/** The family page a model belongs to, for the link back from its own page. */
export function familyByModel(pages: readonly FamilyPage[]): Map<string, { name: string; path: string }> {
  return new Map(
    pages.flatMap((page) =>
      page.members.map((member) => [member.id, { name: page.name, path: page.path }] as const),
    ),
  );
}

export function familyFaq(page: FamilyPage): Faq[] {
  const sold = page.members.filter((member) => member.model.status !== 'deprecated');
  const cheapest = (sold.length > 0 ? sold : page.members).at(-1)!;
  return [
    { question: `How much does ${page.name} cost?`, answer: page.answer },
    {
      question: `Which ${page.name} model is cheapest?`,
      answer: `${cheapest.model.displayName}, at ${rates(cheapest)}. A cheaper model in a family is a smaller one: try it on your own prompts first.`,
    },
  ];
}

export function renderFamilyPage(page: FamilyPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Models', path: '/models/' },
    { label: page.name, path: null },
  ];
  const example = page.target.examples.find((entry) => entry.profile.id === BILLED);
  if (!example) throw new Error(`${page.path}: no ${BILLED} workload to price`);
  const rows = page.members
    .map((member) => {
      const bill = member.examples.find((entry) => entry.profile.id === BILLED)?.perMonth ?? 0;
      const until = untilPromoEnds(member.model.pricing, member.effective);
      return `            <tr>
              <th scope="row" class="r-name"><a href="${escapeHtml(href(ctx, member.path))}">${escapeHtml(member.model.displayName)}</a>${member.model.status === 'deprecated' ? ' <span class="pill">Retired</span>' : ''}${until ? ` <span class="unit">${escapeHtml(until.trim())}</span>` : ''}</th>
              <td class="num r-in">${escapeHtml(rateFigure(member.effective.input))}</td>
              <td class="num r-out">${escapeHtml(rateFigure(member.effective.output))}</td>
              <td class="num r-main r-month">${escapeHtml(formatMoney(bill))}</td>
            </tr>`;
    })
    .join('\n');
  const faqs = familyFaq(page);
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">${escapeHtml(page.answer)}</p>
        <div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">USD per 1M tokens, standard tier</caption>
            <thead><tr><th>Model</th><th class="num">Input</th><th class="num">Output</th><th class="num">Coding agent / month</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        <p class="muted small">The monthly bill is for ${escapeHtml(example.profile.summary)}, with no caching or batch discount. Each model&rsquo;s page shows the token counts, two more workloads, and where its price was read.</p>
${faqSection(faqs)}      </main>`;
  return layout(ctx, {
    pageType: 'model',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: page.members.length,
          itemListElement: page.members.map((member, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: member.model.displayName,
            url: absolute(ctx, member.path),
          })),
        },
      },
      ...faqLd(faqs),
    ],
    body,
  });
}
