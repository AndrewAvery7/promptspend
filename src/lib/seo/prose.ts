/**
 * The narrow markdown this repo's writing content actually uses, turned into
 * HTML for the generated pages.
 *
 * Deliberately not a general-purpose parser or a new dependency: the pieces
 * used here are `## ` headings, blank-line-separated paragraphs, fenced code
 * blocks, unordered lists, links, `**bold**` and `` `code` `` spans. Nothing
 * else is supported, and anything outside that set (blockquotes, images) passes
 * through as a literal paragraph rather than silently vanishing — a markdown
 * feature nobody wrote a renderer for should fail loud in review, not render
 * as plain, un-styled text with no explanation.
 */

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/**
 * `**bold**`, `` `code` `` and links within a run of text already destined for
 * HTML. A link may be `https:`, `mailto:` or a path on this site (`/models/`),
 * which is written under `basePath` so it also works on the project-pages
 * build at `/promptspend/`. A protocol-relative `//host` is not a site path and
 * stays literal text.
 */
function inline(text: string, basePath: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(
      /\[([^\]]+)\]\((https:\/\/[^\s)]+|mailto:[^\s)]+|\/(?!\/)[^\s)]*)\)/g,
      (_, label: string, href: string) => {
        if (href.startsWith('mailto:')) return emailOff(`<a href="${href}">${label}</a>`);
        const target = href.startsWith('/') ? `${basePath}${href.slice(1)}` : href;
        return `<a href="${target}">${label}</a>`;
      },
    );
}

/**
 * Keeps Cloudflare's Email Address Obfuscation away from an address.
 *
 * promptspend.com runs it, and it rewrites every address in a page into a
 * `/cdn-cgi/l/email-protection` link that crawlers report as a broken link on
 * every page (Ahrefs, 2026-11-28: 426 pages). Cloudflare leaves anything
 * between these markers alone, so the address stays a plain `mailto:` link.
 * `npm run check:seo` fails on any address outside them.
 */
export function emailOff(html: string): string {
  return `<!--email_off-->${html}<!--/email_off-->`;
}

export interface ParsedContent {
  meta: Record<string, string>;
  body: string;
}

/**
 * `---\nkey: value\n---\n<body>`. Hand-rolled rather than a frontmatter
 * library because the fields are three lines of `key: value` — a real parser
 * would be more code than the format it's parsing.
 */
export function parseFrontmatter(raw: string): ParsedContent {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error('content file has no --- frontmatter block');
  const [, frontmatter, body] = match;
  const meta: Record<string, string> = {};
  for (const line of frontmatter!.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const separator = line.indexOf(':');
    if (separator === -1) throw new Error(`frontmatter line is not "key: value": ${line}`);
    meta[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return { meta, body: body!.trim() };
}

/** Markdown body to HTML. See the module doc for exactly what's supported. */
export function renderMarkdown(markdown: string, basePath = '/'): string {
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const blocks = markdown.split(/\r?\n\r?\n+/);
  const html: string[] = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1]!.length;
      html.push(`<h${level}>${inline(heading[2]!, base)}</h${level}>`);
      continue;
    }

    const fence = /^```(\w*)\r?\n([\s\S]*?)\r?\n```$/.exec(trimmed);
    if (fence) {
      const lang = fence[1] ? ` class="language-${escapeHtml(fence[1])}"` : '';
      // Focusable, because a long line scrolls sideways on a phone and a
      // keyboard user could otherwise never scroll it (axe:
      // scrollable-region-focusable).
      html.push(`<pre tabindex="0"><code${lang}>${escapeHtml(fence[2]!)}</code></pre>`);
      continue;
    }

    const listItems = trimmed.split(/\r?\n/);
    if (listItems.every((line) => /^-\s+\S/.test(line))) {
      html.push(
        `<ul>${listItems.map((line) => `<li>${inline(line.replace(/^-\s+/, ''), base)}</li>`).join('')}</ul>`,
      );
      continue;
    }

    // A run of consecutive lines is one paragraph; a single '\n' inside it is
    // a soft wrap in the source, not a break, so it collapses to one space.
    html.push(`<p>${inline(trimmed.replace(/\r?\n/g, ' '), base)}</p>`);
  }

  return html.join('\n');
}
