/**
 * The pages people write by hand, for the page ledger: the information pages
 * (`src/content/information/*.md`), PromptSpend It (`/receipt/`) and the phone
 * apps' page (`/app/`).
 *
 * The generated pages have always been dated by a fingerprint of their content.
 * These were dated by hand, and nobody noticed when the hand forgot: on
 * 2026-12-30 the sitemap still said `/alerts/` last changed on December 2 and
 * `/receipt/` on September 4, though both were rewritten on December 29.
 * `/app/` still said September 23 the day after, for the same reason.
 *
 * Only words count. A figure filled in at build time, a class name or a moved
 * function is not the page changing.
 */
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';

import type { Faq } from '@/lib/seo/faq';
import { APP_PAGE_PATH } from '@/lib/links';
import { fingerprint, type LedgerPage } from '@/lib/seo/ledger';
import { parseFrontmatter } from '@/lib/seo/prose';
import { renderAppPage } from '@/lib/seo/render';

export const INFORMATION_DIR = 'src/content/information';
export const RECEIPT_PATH = '/receipt/';

/** Everything the PromptSpend It page says, in the order it is read. */
export const RECEIPT_SOURCES = [
  'receipt/index.html',
  'src/receipt/ReceiptHero.tsx',
  'src/receipt/ReceiptPage.tsx',
  'src/receipt/ReceiptObject.tsx',
  'src/receipt/ShareReceiptBuilder.tsx',
  'packages/core/src/receipt/spec.ts',
] as const;

const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The text between a component's tags, without its code, comments or attributes. */
export function jsxWords(source: string): string[] {
  const words: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      const text = squeeze(node.text);
      if (text) words.push(text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return words;
}

/** A page's title and its descriptions, as a search result or a shared link shows them. */
export function headWords(html: string): string[] {
  return [
    squeeze(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? ''),
    ...[...html.matchAll(/<meta\b[^>]*?(?:name|property)="(?:og:)?(?:title|description)"[^>]*>/g)].map(
      ([tag]) => squeeze(/content="([^"]*)"/.exec(tag)?.[1] ?? ''),
    ),
  ];
}

export function informationPage(raw: string, faqs: readonly Faq[] = []): LedgerPage {
  const { meta, body } = parseFrontmatter(raw);
  const { slug, title, description, heading } = meta;
  return {
    path: `/${slug}/`,
    // Line endings and the hand-typed review date are not the page.
    fingerprint: fingerprint({ title, description, heading, body: body.replace(/\r\n/g, '\n').trim(), faqs }),
  };
}

export function receiptPage(sources: Readonly<Record<(typeof RECEIPT_SOURCES)[number], string>>): LedgerPage {
  return {
    path: RECEIPT_PATH,
    fingerprint: fingerprint(
      RECEIPT_SOURCES.map((file) => {
        if (file.endsWith('.html')) return headWords(sources[file]);
        // The instructions a visitor copies are plain text in this one file.
        if (file.endsWith('.ts')) return squeeze(sources[file]);
        return jsxWords(sources[file]);
      }),
    ),
  };
}

/** `html` is the whole page. Only its own words count: not the header and footer every page shares, nor a link's address. */
export function appPage(html: string): LedgerPage {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1];
  if (!main) throw new Error('the app page has no <main> to read');
  return {
    path: APP_PAGE_PATH,
    fingerprint: fingerprint([headWords(html), squeeze(main.replace(/<[^>]*>/g, ' '))]),
  };
}

/** The app page with nothing in it that depends on the build: the same words give the same page every day. */
const drawAppPage = (): string =>
  renderAppPage(
    {
      siteUrl: 'https://promptspend.com',
      basePath: '/',
      cssPath: '/pages.css',
      apiUrl: 'https://promptspend.dev',
      hashInline: () => '',
      generatedAt: '2026-01-01',
    },
    '2026-01-01',
  );

export async function writtenPages(root: string, faqs: readonly Faq[]): Promise<LedgerPage[]> {
  const read = (file: string) => readFile(resolve(root, file), 'utf8');
  const files = (await readdir(resolve(root, INFORMATION_DIR))).filter((name) => name.endsWith('.md'));
  const pages = await Promise.all(
    files.map(async (file) =>
      informationPage(await read(`${INFORMATION_DIR}/${file}`), file === 'faq.md' ? faqs : []),
    ),
  );
  const sources = Object.fromEntries(
    await Promise.all(RECEIPT_SOURCES.map(async (file) => [file, await read(file)] as const)),
  ) as Record<(typeof RECEIPT_SOURCES)[number], string>;
  return [...pages, receiptPage(sources), appPage(drawAppPage())];
}
