/**
 * `/speech-to-text/`, `/text-to-speech/` and `/reranking/`: what each vendor
 * charges, and what a month of the reader's own volume comes to, on one table.
 *
 * The prices are read by hand into `data/speech-and-reranking.json`, twice
 * each, and age like the host and embedding prices (`other-prices.ts`): the
 * build warns after 45 days and a row disappears after 90. Speech is billed by
 * the minute or the character and re-ranking by the search, so none of it is
 * ever put in a table with text, image or video models.
 *
 * Complete without JavaScript: the bills for the opening figures are drawn
 * here, and `src/chrome/unit-price-calculator.ts` redraws them.
 */
import { PRIVATE_BOX_HTML } from '../analytics/private-box';
import { formatCount, formatDay, formatListPrice, formatMoney } from '../engine/format';
import {
  billsFor,
  DEFAULT_USAGE,
  laterText,
  ratePrice,
  SPEECH_LISTS,
  type NoUnitPrice,
  type Rate,
  type SpeechAndReranking,
  type SpeechList,
  type UnitPrice,
  type Usage,
} from '../unit-prices';
import type { Faq } from './faq';
import { ageInDays, HIDE_DAYS, REREAD_DAYS } from './other-prices';
import { verdictCard } from './price-cards';
import {
  absolute,
  breadcrumbHtml,
  breadcrumbLd,
  escapeHtml,
  faqLd,
  faqSection,
  href,
  layout,
  type RenderContext,
} from './render';

export const SPEECH_TO_TEXT_PATH = '/speech-to-text/';
export const TEXT_TO_SPEECH_PATH = '/text-to-speech/';
export const RERANKING_PATH = '/reranking/';

interface Field {
  name: keyof Usage;
  label: string;
  step: number;
}

interface SpeechPage {
  path: string;
  title: string;
  description: string;
  heading: string;
  crumb: string;
  lede: string;
  fields: Field[];
  tables: { list: SpeechList; heading: string; intro: string; what: string }[];
  /** The opening figures in words: "10,000 minutes a month". */
  opening: string;
  without: NoUnitPrice['list'];
  /** Paragraphs under "What the bill leaves out". */
  leftOut: string[];
  faqs: Faq[];
  /** For llms.txt. */
  llms: string;
}

const n = formatCount;

export const SPEECH_PAGES: readonly SpeechPage[] = [
  {
    path: SPEECH_TO_TEXT_PATH,
    title: 'Speech-to-text API prices per minute and hour, by vendor',
    description:
      'What speech-to-text APIs charge for recorded and live audio, read on each vendor’s own page. Enter your minutes to see a month’s bill and the sum behind it.',
    heading: 'Speech-to-text API prices',
    crumb: 'Speech to text',
    lede: 'What each vendor charges to turn audio into text, read on its own pricing page. Some quote a minute and some an hour, so the monthly bill is the column to compare.',
    fields: [{ name: 'minutes', label: 'Minutes of audio a month', step: 100 }],
    tables: [
      {
        list: 'recorded',
        heading: 'Recorded audio',
        intro: 'You send a finished file and wait for the text.',
        what: 'recorded audio',
      },
      {
        list: 'live',
        heading: 'Live audio',
        intro: 'The text comes back while someone is still speaking. It usually costs more than a recording.',
        what: 'live audio',
      },
    ],
    opening: `${n(DEFAULT_USAGE.minutes)} minutes a month`,
    without: 'speechToText',
    leftOut: [
      'Free allowances, yearly contracts and volume discounts, except the ones Google publishes. Extras such as naming each speaker or removing personal details are often billed on top.',
      'How well each one hears. A cheaper model that mishears your callers costs more to correct, so try two or three on your own recordings first.',
    ],
    faqs: [
      {
        question: 'Why do some vendors charge by the hour and others by the minute?',
        answer:
          'It is only how they write it. Most of them count seconds, so $0.24 an hour is $0.004 a minute. The monthly bill puts them on one scale.',
      },
      {
        question: 'Does silence cost money?',
        answer:
          'Usually, yes. Recorded audio is billed by the length of the file. For live audio some vendors bill for as long as the connection is open, so close it when nobody is speaking.',
      },
    ],
    llms: 'what each vendor charges per minute or hour of recorded and live audio, with a monthly calculator',
  },
  {
    path: TEXT_TO_SPEECH_PATH,
    title: 'Text-to-speech API prices: cost per character, by vendor',
    description:
      'What text-to-speech APIs charge per character or per audio token, read on each vendor’s own page. Enter your characters to see a month’s bill and the sum.',
    heading: 'Text-to-speech API prices',
    crumb: 'Text to speech',
    lede: 'What each vendor charges to read text aloud, from its own pricing page. Most bill by the character. Google’s Gemini voices bill by the audio they make, so for those we have to assume how fast the voice speaks.',
    fields: [
      { name: 'characters', label: 'Characters a month', step: 10_000 },
      { name: 'charactersPerMinute', label: 'Characters in a minute of speech', step: 10 },
    ],
    tables: [
      {
        list: 'textToSpeech',
        heading: 'Voice models, by monthly bill',
        intro: 'Spaces and punctuation count as characters. A page of English is about 3,000.',
        what: 'text to speech',
      },
    ],
    opening: `${n(DEFAULT_USAGE.characters)} characters a month`,
    without: 'textToSpeech',
    leftOut: [
      'Free allowances, volume discounts and monthly plans. Making a copy of a voice is often charged separately.',
      `The minute of speech is our assumption: ${n(DEFAULT_USAGE.charactersPerMinute)} characters, an ordinary reading pace in English. It changes only the Gemini rows. For the text those models read, we count four characters to a token.`,
      'How natural each voice sounds. Listen before you choose.',
    ],
    faqs: [
      {
        question: 'How many characters are in an hour of speech?',
        answer: `About ${n(DEFAULT_USAGE.charactersPerMinute * 60)} at ${n(DEFAULT_USAGE.charactersPerMinute)} characters a minute. A slow voice uses fewer and a fast one more.`,
      },
      {
        question: 'Am I charged again when the same line is played twice?',
        answer:
          'Not if you keep the audio file. You pay to make the speech, so save lines you use often, such as a greeting, and play the saved copy.',
      },
    ],
    llms: 'what each vendor charges per character or audio token to read text aloud, with a monthly calculator',
  },
  {
    path: RERANKING_PATH,
    title: 'Re-ranking API prices: cost per 1,000 searches, by vendor',
    description:
      'What re-ranking APIs charge per search or per token, read on each vendor’s own page. Enter your searches and document sizes to see a month’s bill and the sum.',
    heading: 'Re-ranking API prices',
    crumb: 'Re-ranking',
    lede: 'A re-ranker takes the documents a search found and puts the most useful ones first, before a chatbot reads them. Some vendors charge for each search and some for every token read, so which is cheaper depends on how much text you send.',
    fields: [
      { name: 'searches', label: 'Searches a month', step: 1000 },
      { name: 'documents', label: 'Documents per search', step: 5 },
      { name: 'documentTokens', label: 'Tokens per document', step: 50 },
      { name: 'questionTokens', label: 'Tokens in the question', step: 5 },
    ],
    tables: [
      {
        list: 'reranking',
        heading: 'Re-rankers, by monthly bill',
        intro:
          '“Document” here means the passage you send, often a paragraph or two. A token is about four characters of English.',
        what: 're-ranking',
      },
    ],
    opening: `${n(DEFAULT_USAGE.searches)} searches a month, each over ${DEFAULT_USAGE.documents} documents of ${DEFAULT_USAGE.documentTokens} tokens`,
    without: 'reranking',
    leftOut: [
      'Free allowances and monthly minimums, which the notes name. The search itself and the model that writes the answer are billed separately.',
      'How well each one ranks. Try it on questions your own users ask.',
    ],
    faqs: [
      {
        question: 'Is a price per search or per token cheaper?',
        answer:
          'Per token usually wins when you send a few short passages. Per search can win when you send close to 100 passages of about 500 tokens or more, if the vendor does not split them. Very long passages help less than you might expect, because Amazon and Cohere split them and count every piece. Change the document figures above to see where they cross for you.',
      },
      {
        question: 'Do I need a re-ranker?',
        answer:
          'Not always. It helps most when the right passage is found but sits too far down the list. Sending the model fewer, better passages can also save more than the re-ranker costs.',
      },
    ],
    llms: 'what each vendor charges per 1,000 searches or per 1M tokens to re-rank search results, with a monthly calculator',
  },
];

const fresh = (readOn: string, asOf: Date): boolean => ageInDays(readOn, asOf) <= HIDE_DAYS;
const dayOf = (asOf: Date): string => asOf.toISOString().slice(0, 10);

/** What a person should reread or remove, said by the build. */
export function speechWarnings(prices: SpeechAndReranking, asOf: Date): string[] {
  const rows = SPEECH_LISTS.flatMap((list) => prices[list]);
  const old = [...rows, ...prices.noUnitPrice].filter((row) => ageInDays(row.readOn, asOf) > REREAD_DAYS);
  const oldest = old.map((row) => row.readOn).sort()[0];
  return [
    ...(oldest
      ? [
          `${old.length} speech and re-ranking prices are due to be read again; the oldest was read ${ageInDays(oldest, asOf)} days ago`,
        ]
      : []),
    ...rows
      .filter((row) => row.ends !== undefined && row.ends <= dayOf(asOf))
      .map((row) => `${row.vendor} ${row.name} was shut down on ${row.ends}; remove its row`),
  ];
}

/** Everything under a price that a buyer has to know, in one line of HTML. */
function notes(row: UnitPrice, day: string): string {
  const from = row.later ? formatDay(row.later.from) : '';
  const later = laterText(row, DEFAULT_USAGE, day, from);
  const coming = later
    ? `<span class="up-later" data-from="${escapeHtml(from)}">${escapeHtml(later)}</span>`
    : '';
  const rest = [
    row.ends ? `Shuts down on ${formatDay(row.ends)}.` : '',
    row.rate.per === 'minute' && row.rate.tiers
      ? `Costs less past ${n(row.rate.tiers[0]!.above)} minutes a month.`
      : '',
    row.note ?? '',
    row.free ? `Free: ${row.free.charAt(0).toLowerCase()}${row.free.slice(1)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [coming, escapeHtml(rest)].filter(Boolean).join(' ');
}

/** The part of a row the page's script needs to work the bill out again. */
const forScript = ({ rate, later, ends }: UnitPrice): string =>
  escapeHtml(JSON.stringify({ rate, ...(later ? { later } : {}), ...(ends ? { ends } : {}) }));

function table(rows: UnitPrice[], heading: string, asOf: Date): string {
  const day = dayOf(asOf);
  const oldest = rows.map((row) => row.readOn).sort()[0]!;
  return `<div class="card tablewrap" tabindex="0">
          <table class="rows up-table">
            <caption class="unit cap">${escapeHtml(heading)}, cheapest first. USD, before free allowances. Checked ${escapeHtml(formatDay(oldest))}</caption>
            <thead><tr><th>Model</th><th>Vendor</th><th>Price</th><th class="num">A month</th><th>How it adds up</th></tr></thead>
            <tbody>
${billsFor(rows, DEFAULT_USAGE, day)
  .map(({ row, rate, usd, working }) => {
    const more = notes(row, day);
    return `              <tr data-row="${forScript(row)}">
                <td class="r-name"><a href="${escapeHtml(row.url)}" rel="nofollow noopener">${escapeHtml(row.name)}</a></td>
                <td class="r-sub">${escapeHtml(row.vendor)}</td>
                <td class="r-note2 up-price">${row.estimate ? 'About ' : ''}<span class="up-rate">${escapeHtml(ratePrice(rate))}</span></td>
                <td class="num r-main r-month up-bill">${escapeHtml(formatMoney(usd))}</td>
                <td class="r-note"><span class="up-working">${escapeHtml(working)}</span>${more ? `<br>${more}` : ''}</td>
              </tr>`;
  })
  .join('\n')}
            </tbody>
          </table>
        </div>`;
}

function fieldHtml(field: Field): string {
  return `<label class="ie-field"><span>${escapeHtml(field.label)}</span><input ${PRIVATE_BOX_HTML} id="up-${field.name}" name="${field.name}" type="number" inputmode="numeric" min="0" step="${field.step}" value="${DEFAULT_USAGE[field.name]}" /></label>`;
}

/** The unit an offer in the structured data is priced for, and what one figure leaves unsaid. */
const offer = ({ estimate }: UnitPrice, rate: Rate): { price: number; unitText: string; said?: string } =>
  rate.per === 'audio tokens'
    ? {
        price: rate.audioOut,
        unitText: '1M audio tokens',
        said: `Plus ${formatListPrice(rate.textIn)} per 1M text tokens in`,
      }
    : {
        price: rate.usd,
        unitText: rate.per,
        ...(estimate ? { said: 'The vendor’s own estimate; it bills by tokens' } : {}),
      };

/** "Google Cloud, WaveNet voices", and how many others cost the same. */
function named(bills: { row: UnitPrice; usd: number }[], usd: number): string {
  const [first, ...others] = bills.filter((bill) => formatMoney(bill.usd) === formatMoney(usd));
  const more = others.length ? `, and ${others.length} more at that price` : '';
  return `${first!.row.vendor}, ${first!.row.name}${more}`;
}

const ELSEWHERE: { path: string; label: string }[] = [
  ...SPEECH_PAGES.map((page) => ({ path: page.path, label: page.heading })),
  { path: '/cheapest/document-search/', label: 'Cheapest models for searching documents' },
  { path: '/models/', label: 'Every text model’s price' },
  { path: '/images/', label: 'Image prices' },
  { path: '/video/', label: 'Video prices' },
];

export function speechLastmod(page: SpeechPage, prices: SpeechAndReranking): string {
  return page.tables
    .flatMap(({ list }) => prices[list].map((row) => row.readOn))
    .sort()
    .at(-1)!;
}

export function renderSpeechPage(
  page: SpeechPage,
  prices: SpeechAndReranking,
  asOf: Date,
  script: string | undefined,
  ctx: RenderContext,
): string {
  const day = dayOf(asOf);
  const crumbs = [
    { label: 'PromptSpend', path: '/' },
    { label: page.crumb, path: null },
  ];
  const tables = page.tables
    .map((entry) => {
      const rows = prices[entry.list].filter((row) => fresh(row.readOn, asOf));
      return { ...entry, rows, bills: billsFor(rows, DEFAULT_USAGE, day) };
    })
    .filter(({ bills }) => bills.length > 0);
  const without = prices.noUnitPrice.filter(
    (entry) =>
      entry.list === page.without &&
      fresh(entry.readOn, asOf) &&
      !(entry.ends !== undefined && day >= entry.ends),
  );
  const answer = tables
    .map(({ what, bills }) => {
      const [low, high] = [bills[0]!.usd, bills.at(-1)!.usd];
      return `For ${what}, the ${bills.length} prices here run from ${formatMoney(low)} (${named(bills, low)}) to ${formatMoney(high)} (${named(bills, high)}).`;
    })
    .join(' ');
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">${escapeHtml(page.lede)}</p>
${
  tables.length === 0
    ? '        <p class="note">These prices were last read more than 90 days ago, so we have taken them down until we read them again.</p>\n'
    : `        ${verdictCard(`${page.opening.charAt(0).toUpperCase()}${page.opening.slice(1)} at list price. ${answer}`)}
        <section id="calculator" class="card ie up-calculator">
          <h2>Work out your month</h2>
          <div class="ie-inputs">
            ${page.fields.map(fieldHtml).join('\n            ')}
          </div>
          <p class="ie-needs-js note">Changing the figures needs JavaScript. The bills below are for ${escapeHtml(page.opening)}.</p>
          <p class="up-status" role="status"></p>
        </section>
${tables
  .map(
    (
      entry,
    ) => `        <h2${page.tables.length > 1 ? ` id="${entry.list}"` : ''}>${escapeHtml(entry.heading)}</h2>
        <p>${escapeHtml(entry.intro)}</p>
        <div class="up-list" data-what="${escapeHtml(entry.what)}">
        ${table(entry.rows, entry.heading, asOf)}
        </div>
`,
  )
  .join('')}`
}${
    without.length === 0
      ? ''
      : `        <h2 id="no-unit-price">No public unit price</h2>
        <p>These vendors give no price we can put in the table, so we leave them out rather than guess.</p>
        <ul>
${without
  .map(
    (entry) =>
      `          <li><a href="${escapeHtml(entry.url)}" rel="nofollow noopener">${escapeHtml(entry.vendor)}</a> ${escapeHtml(entry.why)} Read ${escapeHtml(formatDay(entry.readOn))}.</li>`,
  )
  .join('\n')}
        </ul>
`
  }        <h2 id="left-out">What the bill leaves out</h2>
        <ul>
${page.leftOut.map((text) => `          <li>${escapeHtml(text)}</li>`).join('\n')}
        </ul>
        <h2>How these prices are checked</h2>
        <p>Every price is read twice on the vendor&rsquo;s own page, by two readers who don&rsquo;t see each other&rsquo;s figures, and goes in only when both agree. We read them all again at least every 45 days. A price that has gone 90 days without a new reading is taken down. Vendors change prices without notice, so open the linked page before you commit. Found a mistake? <a href="${escapeHtml(href(ctx, '/support/'))}">Tell us</a>.</p>
${faqSection(page.faqs)}        <h2>Other prices</h2>
        <ul class="plain">
${ELSEWHERE.filter(({ path }) => path !== page.path)
  .map(
    ({ path, label }) =>
      `          <li><a href="${escapeHtml(href(ctx, path))}">${escapeHtml(label)}</a></li>`,
  )
  .join('\n')}
        </ul>
      </main>`;

  const listed = tables.flatMap(({ bills }) => bills);
  return layout(ctx, {
    pageType: 'hub',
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
        dateModified: speechLastmod(page, prices),
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: listed.length,
          itemListElement: listed.map(({ row, rate }, index) => {
            const { price, unitText, said } = offer(row, rate);
            return {
              '@type': 'ListItem',
              position: index + 1,
              item: {
                '@type': 'Service',
                name: row.name,
                serviceType: page.crumb,
                provider: { '@type': 'Organization', name: row.vendor },
                offers: {
                  '@type': 'Offer',
                  url: row.url,
                  price,
                  priceCurrency: 'USD',
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price,
                    priceCurrency: 'USD',
                    unitText,
                    ...(said ? { description: said } : {}),
                  },
                },
              },
            };
          }),
        },
      },
      ...faqLd(page.faqs),
    ],
    scripts: script && tables.length > 0 ? [script] : [],
    body,
  });
}
