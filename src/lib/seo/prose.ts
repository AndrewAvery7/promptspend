/**
 * The narrow markdown this repo's writing content actually uses, turned into
 * HTML for the generated pages.
 *
 * Deliberately not a general-purpose parser or a new dependency: the pieces
 * used here are `## ` headings, blank-line-separated paragraphs, fenced code
 * blocks, unordered and numbered lists, pipe tables, images on a line of their
 * own (`![alt](/path.png)`, site paths only), links, `**bold**` and
 * `` `code` `` spans. Nothing else is supported, and anything outside that
 * set (blockquotes, inline images, remote images) passes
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

/** The cells of one `| a | b |` row, outer pipes optional. */
function tableCells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((cell) => cell.trim());
}

const TABLE_RULE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/;

/**
 * What a column holds, read from its header, so a price table can be drawn
 * as one: the old price muted and struck through, the new one in bold, dates
 * quiet, a "Change" column as colored labels. Anything unrecognised is plain.
 */
function columnRole(header: string): string | null {
  const h = header.toLowerCase();
  if (/^(before|was|old)\b/.test(h)) return 'was';
  if (/^(now|after|new price)\b/.test(h)) return 'now';
  if (/^(change|status|what changed)\b/.test(h)) return 'change';
  if (/(confirmed|date|added|updated|until)/.test(h)) return 'date';
  if (/(price|cost)/.test(h)) return 'price';
  return null;
}

/** The color of a "Change" label: a cut reads green, an increase red, an ended deal amber. */
function changeTone(text: string): string {
  if (/\b(cut|drop|drops|dropped|lower|lowered|cheaper|decrease|free)\b/i.test(text)) return 'down';
  if (/\b(rise|rises|raised|increase|increased|higher|hike)\b/i.test(text)) return 'up';
  if (/\b(ended|ends|expired|expires|ending|retired|deprecated)\b/i.test(text)) return 'ended';
  return 'info';
}

/** A cell's HTML; in a price column a "(intro ... until ...)" note goes on its own quieter line. */
function cellHtml(cell: string, role: string | null, base: string): string {
  const html = inline(cell, base);
  if (role === 'change') return `<span class="tag tag-${changeTone(cell)}">${html}</span>`;
  // Only price columns carry notes like "(intro $0.50 / $2.50 until 2027-05-16)".
  if (role !== 'price' && role !== 'was' && role !== 'now') return html;
  if (/<a |<code>/.test(html)) return html;
  const note = /\s*\(([^()]+)\)\s*$/.exec(html);
  const main = note ? html.slice(0, note.index) : html;
  // The old price is struck through on its own, so its note stays readable.
  const price = role === 'was' ? `<s>${main}</s>` : main;
  return note ? `${price} <span class="cell-note">(${note[1]})</span>` : price;
}

/**
 * A pipe table: a header row, a `| --- | ---: |` rule, then body rows, every
 * line starting with `|`. A `---:` rule right-aligns that column (prices,
 * counts). The first cell of each row is its row header (the model name). The
 * table sits in a focusable scroll box because a wide one scrolls sideways on
 * a phone (axe: scrollable-region-focusable). Returns null for anything that
 * isn't a well-formed table, which then falls through to a paragraph and shows
 * up in review.
 */
function renderTable(lines: string[], base: string): string | null {
  if (lines.length < 2 || !lines.every((line) => line.trim().startsWith('|'))) return null;
  if (!TABLE_RULE.test(lines[1]!.trim())) return null;
  const header = tableCells(lines[0]!);
  const numeric = tableCells(lines[1]!).map((rule) => rule.endsWith(':') && !rule.startsWith(':'));
  const rows = lines.slice(2).map(tableCells);
  if (rows.some((row) => row.length !== header.length)) return null;
  const roles = header.map(columnRole);
  const cls = (i: number) => {
    const names = [numeric[i] ? 'num' : '', roles[i] ? `col-${roles[i]}` : ''].filter(Boolean);
    return names.length ? ` class="${names.join(' ')}"` : '';
  };
  const head = header.map((cell, i) => `<th scope="col"${cls(i)}>${inline(cell, base)}</th>`).join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, i) =>
            i === 0
              ? `<th scope="row"${cls(i)}>${cellHtml(cell, roles[i] ?? null, base)}</th>`
              : `<td${cls(i)}>${cellHtml(cell, roles[i] ?? null, base)}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('');
  return `<div class="tablewrap data-table" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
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
      // Something to link to: `## See or delete your data` is `#see-or-delete-your-data`.
      const id = heading[2]!
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      html.push(`<h${level} id="${id}">${inline(heading[2]!, base)}</h${level}>`);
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

    const lines = trimmed.split(/\r?\n/);

    const table = renderTable(lines, base);
    if (table) {
      html.push(table);
      continue;
    }

    // An image alone on its line. Site paths only: the page's Content Security
    // Policy admits images from this site, so a remote address would show as a
    // broken image rather than fail in review.
    const image = /^!\[([^\]]*)\]\((\/(?!\/)[^\s)]+)\)$/.exec(trimmed);
    if (image) {
      const src = `${base}${image[2]!.slice(1)}`;
      html.push(
        `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(image[1]!)}" loading="lazy" decoding="async"></figure>`,
      );
      continue;
    }

    if (lines.every((line) => /^\d+\.\s+\S/.test(line))) {
      html.push(
        `<ol>${lines.map((line) => `<li>${inline(line.replace(/^\d+\.\s+/, ''), base)}</li>`).join('')}</ol>`,
      );
      continue;
    }

    const listItems = lines;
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
