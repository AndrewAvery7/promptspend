import { describe, expect, it } from 'vitest';
import { parseFrontmatter, renderMarkdown } from './prose';

describe('parseFrontmatter', () => {
  it('splits the --- block into meta fields and leaves the rest as body', () => {
    const { meta, body } = parseFrontmatter(
      '---\nslug: hello-world\ntitle: Hello World\n---\nFirst paragraph.\n',
    );
    expect(meta).toEqual({ slug: 'hello-world', title: 'Hello World' });
    expect(body).toBe('First paragraph.');
  });

  it('refuses a file with no frontmatter block', () => {
    expect(() => parseFrontmatter('Just a paragraph, no --- markers.')).toThrow(/no --- frontmatter block/);
  });

  it('refuses a frontmatter line that is not key: value', () => {
    expect(() => parseFrontmatter('---\nslug hello-world\n---\nbody\n')).toThrow(/not "key: value"/);
  });
});

describe('renderMarkdown', () => {
  it('turns "## " into an h2 and a blank-line-separated block into a paragraph', () => {
    const html = renderMarkdown('## A heading\n\nA paragraph.');
    expect(html).toBe('<h2 id="a-heading">A heading</h2>\n<p>A paragraph.</p>');
  });

  it('renders **bold** and `code` spans inside a paragraph', () => {
    expect(renderMarkdown('Some **bold** text and `inline code`.')).toBe(
      '<p>Some <strong>bold</strong> text and <code>inline code</code>.</p>',
    );
  });

  it('renders safe links and unordered lists', () => {
    expect(
      renderMarkdown('- [Support](https://promptspend.com/support/)\n- [Email](mailto:info@promptspend.com)'),
    ).toBe(
      '<ul><li><a href="https://promptspend.com/support/">Support</a></li><li><!--email_off--><a href="mailto:info@promptspend.com">Email</a><!--/email_off--></li></ul>',
    );
  });

  it('links a path on this site under the base path', () => {
    expect(renderMarkdown('- [Every model](/models/)')).toBe(
      '<ul><li><a href="/models/">Every model</a></li></ul>',
    );
    expect(renderMarkdown('See [the API](/api/#endpoints).', '/promptspend/')).toBe(
      '<p>See <a href="/promptspend/api/#endpoints">the API</a>.</p>',
    );
  });

  it('leaves a protocol-relative address as text', () => {
    expect(renderMarkdown('[Elsewhere](//evil.example/)')).toBe('<p>[Elsewhere](//evil.example/)</p>');
  });

  it('does not turn executable URL schemes into links', () => {
    expect(renderMarkdown('[Unsafe](javascript:alert(1))')).toBe('<p>[Unsafe](javascript:alert(1))</p>');
  });

  it('renders a fenced code block as a focusable <pre><code>, tagged with its language', () => {
    const html = renderMarkdown('```bash\ncurl -s https://promptspend.dev\n```');
    expect(html).toBe(
      '<pre tabindex="0"><code class="language-bash">curl -s https://promptspend.dev</code></pre>',
    );
  });

  it('collapses a soft-wrapped paragraph to one line', () => {
    expect(renderMarkdown('Line one\nstill line one.')).toBe('<p>Line one still line one.</p>');
  });

  it('escapes HTML-significant characters in prose, not just in code', () => {
    expect(renderMarkdown('5 < 10 & "quoted"')).toBe('<p>5 &lt; 10 &amp; &quot;quoted&quot;</p>');
  });

  it('renders a pipe table with a header row, inline markdown and right-aligned columns', () => {
    const html = renderMarkdown(
      '| Model | Price |\n| ----- | ----: |\n| **Mistral Large 4** | $0.70 / $2.10 |\n| GPT-5.6 Sol | $5 / $30 |',
    );
    expect(html).toBe(
      '<div class="tablewrap data-table" tabindex="0"><table><thead><tr><th scope="col">Model</th><th scope="col" class="num col-price">Price</th></tr></thead>' +
        '<tbody><tr><th scope="row"><strong>Mistral Large 4</strong></th><td class="num col-price">$0.70 / $2.10</td></tr>' +
        '<tr><th scope="row">GPT-5.6 Sol</th><td class="num col-price">$5 / $30</td></tr></tbody></table></div>',
    );
  });

  it('marks a price table by its headers: old price struck, new price bold, change as a colored label, notes quieter', () => {
    const html = renderMarkdown(
      '| Model | Change | Before | Now | Last confirmed |\n| --- | --- | --- | --- | --- |\n' +
        '| Mistral Large 4 | Price cut | $1.36 / $4.18 | $0.70 / $2.10 | 2026-12-12 |\n' +
        '| Gemini 4 Carbon | Launch rate ended | $2 / $10 (until Nov 30) | $4 / $20 | 2026-12-12 |\n' +
        '| GPT-X | Price increase | $1 / $2 | $2 / $4 | 2026-12-12 |\n' +
        '| New One | Added | - | $1 / $5 | 2026-12-12 |',
    );
    expect(html).toContain(
      '<td class="col-was"><s>$1.36 / $4.18</s></td><td class="col-now">$0.70 / $2.10</td>',
    );
    expect(html).toContain('<td class="col-change"><span class="tag tag-down">Price cut</span></td>');
    expect(html).toContain('<span class="tag tag-ended">Launch rate ended</span>');
    expect(html).toContain('<span class="tag tag-up">Price increase</span>');
    expect(html).toContain('<span class="tag tag-info">Added</span>');
    expect(html).toContain('<s>$2 / $10</s> <span class="cell-note">(until Nov 30)</span>');
    expect(html).toContain('<td class="col-date">2026-12-12</td>');
  });

  it('leaves a malformed table (no rule line, or a ragged row) as a paragraph', () => {
    expect(renderMarkdown('| a | b |\n| c | d |')).toMatch(/^<p>/);
    expect(renderMarkdown('| a | b |\n| --- | --- |\n| only one |')).toMatch(/^<p>/);
  });

  it('renders a numbered list', () => {
    expect(renderMarkdown('1. Review: 80.\n2. Price: **9**.')).toBe(
      '<ol><li>Review: 80.</li><li>Price: <strong>9</strong>.</li></ol>',
    );
  });

  it('renders a site image on its own line under the base path, and leaves a remote one literal', () => {
    expect(renderMarkdown('![Price chart](/writing/img/chart.png)', '/promptspend/')).toBe(
      '<figure><img src="/promptspend/writing/img/chart.png" alt="Price chart" loading="lazy" decoding="async"></figure>',
    );
    expect(renderMarkdown('![x](https://example.com/a.png)')).toMatch(/^<p>/);
  });
});
