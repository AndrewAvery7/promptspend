import { describe, expect, it } from 'vitest';
import {
  blindReading,
  carryForward,
  isFreshShutdownReport,
  matchShutdowns,
  parseDate,
  readNotices,
  SHUTDOWN_CHECK_SCHEMA_VERSION,
  SOURCES,
  tables,
} from './shutdowns';

const [OPENAI, ANTHROPIC, GOOGLE, COHERE, MISTRAL] = SOURCES as [
  (typeof SOURCES)[number],
  (typeof SOURCES)[number],
  (typeof SOURCES)[number],
  (typeof SOURCES)[number],
  (typeof SOURCES)[number],
];

// Shaped like OpenAI's deprecations page on 2026-10-29: an escaped pipe inside
// the model cell, a substitute column that also holds backticked ids, both
// date spellings, and two header wordings.
const OPENAI_MD = `
### 2026-04-22: Legacy GPT model snapshots

| Shutdown date    | Model snapshot                          | Substitute model                      |
| ---------------- | --------------------------------------- | ------------------------------------- |
| October 23, 2026 | \`o1-2024-12-17\` \\| \`o1\`                | \`gpt-5.6-sol\`                       |
| October 23, 2026 | \`gpt-4o-2024-05-13\`                     | \`gpt-5.6-sol\`                       |

| Shutdown date | Model / system                        | Recommended replacement               |
| ------------- | ------------------------------------- | ------------------------------------- |
| Dec 11, 2026  | \`gpt-5-pro\` \\| \`gpt-5-pro-2025-10-06\` | \`gpt-5.6-sol\` (\`reasoning.mode: pro\`) |
`;

const ANTHROPIC_MD = `
| API model name             | Current state | Deprecated         | Tentative retirement date          |
| :------------------------- | :------------ | :----------------- | :--------------------------------- |
| claude-opus-5              | Active        | N/A                | Not sooner than July 24, 2027      |
| claude-opus-4-1-20250805   | Retired       | June 5, 2026       | August 5, 2026                     |
| claude-sonnet-4-5-20250929 | Deprecated    | September 30, 2026 | November 30, 2026                  |
`;

const GOOGLE_HTML = `
<table class="pricing-table"><tr><th>Model</th><th>Release date</th><th>Shutdown date</th><th>Recommended replacement</th></tr>
<tr><td><code>gemini-3.8-flash</code></td><td>September 2, 2026</td><td>No shutdown date announced</td><td></td></tr>
<tr><td>Preview models</td></tr>
<tr><td>gemini-3.1-flash-lite-preview</td><td>March 3, 2026</td><td>May 25, 2026</td><td>gemini-3.1-flash-lite</td></tr>
</table>`;

// Google's page since 2026-12 (aistudio.google.com/docs/deprecations.md): the
// same rows in Markdoc, a section heading between tables, a wrapped cell.
const GOOGLE_MD = `
{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`gemini-3.8-flash\`
  * September 2, 2026
  * No shutdown date announced
  * 
{% /table %}

### Preview models  {% id="preview-models" %}

{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`gemini-3.1-flash-lite-preview\`
  * March 3, 2026
  * May 25, 2026
  * \`gemini-3.1-flash-lite\` (Effective May 25, 2026,
    automatically routing API requests to
    \`gemini-3.1-flash-lite\`)
{% /table %}
`;

// OpenAI's page since 2026-12: the column is "Affected model" and dates are bold.
const OPENAI_MD_2026_12 = `
| Shutdown date    | Affected model                         | Status     | Recommended replacement | Notice date  |
| ---------------- | -------------------------------------- | ---------- | ----------------------- | ------------ |
| **Dec 11, 2026** | \`gpt-5\`, \`gpt-5-2025-08-07\`            | Deprecated | \`gpt-6.2-sol\`           | Jun 11, 2026 |
| **Dec 1, 2026**  | \`/v1/prompts\` and reusable prompt objects | Deprecated | Responses API         | Jun 1, 2026  |

| Shutdown date   | Affected model or feature | Listed replacement | Notice date  |
| --------------- | ------------------------- | ------------------ | ------------ |
| **Dec 1, 2026** | \`gpt-image-1-mini\`        | \`gpt-image-2\`      | Jun 1, 2026  |
`;

// Google's page since about 2026-12-17: the same .md address, now with plain
// HTML tables, a <th> first row in the body and every cell on its own lines.
const GOOGLE_MD_HTML_TABLES = `
### Deprecated models {#gemini-3-deprecated-models}

<table>
<thead>
<tr>
<th>

Model

</th>
<th>

Release date

</th>
<th>

Shutdown date

</th>
<th>

Recommended replacement

</th>
</tr>
</thead>
<tbody>
<tr>
<th>

\`gemini-3.8-flash\`

</th>
<th>

September 2, 2026

</th>
<th>

No shutdown date announced

</th>
<th></th>
</tr>
<tr>
<td>

\`gemini-3.1-flash-lite\`

</td>
<td>

May 7, 2026

</td>
<td>

May 7, 2027

</td>
<td>

\`gemini-3.5-flash-lite\`

</td>
</tr>
</tbody>
</table>
`;

describe('the shut-down check', () => {
  it('reads only exact dates, in either spelling', () => {
    expect(parseDate('October 23, 2026')).toBe('2026-10-23');
    expect(parseDate('Dec 11, 2026')).toBe('2026-12-11');
    expect(parseDate('Sept. 1, 2026')).toBe('2026-09-01');
    expect(parseDate('Not sooner than July 24, 2027')).toBeNull();
    expect(parseDate('To be announced')).toBeNull();
    expect(parseDate('February 30, 2026')).toBeNull();
  });

  it('takes model names from the model column only, never the replacement column', () => {
    const notices = readNotices(OPENAI, OPENAI_MD);
    expect(notices.map((n) => n.name)).toEqual([
      'o1-2024-12-17',
      'o1',
      'gpt-4o-2024-05-13',
      'gpt-5-pro',
      'gpt-5-pro-2025-10-06',
    ]);
    expect(notices.find((n) => n.name === 'gpt-5-pro')?.date).toBe('2026-12-11');
  });

  it('reads HTML tables, restated headers and section rows included', () => {
    expect(tables(GOOGLE_HTML, 'html')[0]![0]).toEqual([
      'Model',
      'Release date',
      'Shutdown date',
      'Recommended replacement',
    ]);
    expect(readNotices({ ...GOOGLE, format: 'html' }, GOOGLE_HTML)).toEqual([
      { name: 'gemini-3.1-flash-lite-preview', date: '2026-05-25', stateAllows: true },
    ]);
  });

  it("reads Google's Markdoc tables, a cell wrapped over several lines included", () => {
    const [first, second] = tables(GOOGLE_MD, 'markdown');
    expect(first).toEqual([
      ['Model', 'Release date', 'Shutdown date', 'Recommended replacement'],
      ['`gemini-3.8-flash`', 'September 2, 2026', 'No shutdown date announced', ''],
    ]);
    expect(second![1]![3]).toBe(
      '`gemini-3.1-flash-lite` (Effective May 25, 2026, automatically routing API requests to `gemini-3.1-flash-lite`)',
    );
    expect(readNotices(GOOGLE, GOOGLE_MD)).toEqual([
      { name: 'gemini-3.1-flash-lite-preview', date: '2026-05-25', stateAllows: true },
    ]);
  });

  it('reads HTML tables inside a page asked for as markdown, as Google has sent since 2026-12-17', () => {
    expect(readNotices(GOOGLE, GOOGLE_MD_HTML_TABLES)).toEqual([
      { name: 'gemini-3.1-flash-lite', date: '2027-05-07', stateAllows: true },
    ]);
    // Both kinds on one page: each row once, whichever reader found it.
    expect(readNotices(GOOGLE, GOOGLE_MD + GOOGLE_MD_HTML_TABLES).map((n) => n.name)).toEqual([
      'gemini-3.1-flash-lite-preview',
      'gemini-3.1-flash-lite',
    ]);
  });

  it('calls a reading blind when it is empty or far shorter than the page has ever been', () => {
    const row = { name: 'x', date: '2027-01-01', stateAllows: true };
    expect(blindReading(GOOGLE, [])).toContain('no dated rows found');
    expect(blindReading(GOOGLE, [row, row, row])).toContain('only 3 dated row(s)');
    expect(blindReading(GOOGLE, Array(GOOGLE.minNotices).fill(row))).toBeUndefined();
    for (const source of SOURCES) expect(source.minNotices).toBeGreaterThan(0);
  });

  it('keeps the dates an unread page last gave, and flags one that passes while it is unread', () => {
    const item = (id: string, date: string, source: (typeof SOURCES)[number]) => ({
      id,
      providerId: source.providerId,
      vendorName: id,
      date,
      shutDown: false,
      source: source.label,
      url: source.url,
    });
    const previous = {
      schemaVersion: SHUTDOWN_CHECK_SCHEMA_VERSION,
      checkedAt: '2026-12-14T07:20:00Z',
      sources: [],
      items: [
        item('gemini-later', '2027-05-07', GOOGLE),
        item('gemini-passed', '2026-12-20', GOOGLE),
        item('gemini-archived', '2026-12-20', GOOGLE),
        item('claude-passed', '2026-12-20', ANTHROPIC),
        item('gpt-read-today', '2026-12-20', OPENAI),
      ],
    };
    const kept = carryForward({
      previous,
      unread: [GOOGLE, ANTHROPIC],
      read: [],
      models: ['gemini-later', 'gemini-passed', 'claude-passed', 'gpt-read-today'].map((id) => ({ id })),
      today: '2026-12-29',
    });
    // Anthropic's page also states whether a model is still active, which cannot
    // be seen while it is unread, so its passed date is not called a shutdown.
    expect(kept.map((i) => `${i.id} ${i.shutDown} ${i.lastReadOn}`)).toEqual([
      'gemini-later false 2026-12-14',
      'gemini-passed true 2026-12-14',
      'claude-passed false 2026-12-14',
    ]);
    // The day it was last read does not creep forward while the page stays unread.
    const next = carryForward({
      previous: { ...previous, checkedAt: '2026-12-29T07:20:00Z', items: kept },
      unread: [GOOGLE],
      read: [],
      models: [{ id: 'gemini-later' }],
      today: '2026-12-30',
    });
    expect(next[0]!.lastReadOn).toBe('2026-12-14');
    expect(carryForward({ previous: undefined, unread: [GOOGLE], read: [], models: [], today: 'x' })).toEqual(
      [],
    );
  });

  it('reads OpenAI\'s bold dates under its "Affected model" header', () => {
    expect(readNotices(OPENAI, OPENAI_MD_2026_12)).toEqual([
      { name: 'gpt-5', date: '2026-12-11', stateAllows: true },
      { name: 'gpt-5-2025-08-07', date: '2026-12-11', stateAllows: true },
      { name: '/v1/prompts', date: '2026-12-01', stateAllows: true },
      { name: 'gpt-image-1-mini', date: '2026-12-01', stateAllows: true },
    ]);
  });

  it('flags a shutdown that has passed and lists one still to come, matching each vendor its own way', () => {
    const models = [
      { id: 'o1', providerId: 'openai' },
      { id: 'gpt-4o', providerId: 'openai' }, // only a dated snapshot was shut down, not gpt-4o
      { id: 'gpt-5-pro', providerId: 'openai' },
      { id: 'claude-opus-4-1', providerId: 'anthropic' }, // matched through its dated snapshot
      { id: 'claude-sonnet-4-5', providerId: 'anthropic' },
      { id: 'claude-opus-5', providerId: 'anthropic' },
      { id: 'gemini-gemini-3.1-flash-lite-preview', providerId: 'google' },
      { id: 'gemini-gemini-3.8-flash', providerId: 'google' },
    ];
    const items = matchShutdowns({
      models,
      results: [
        { source: OPENAI, notices: readNotices(OPENAI, OPENAI_MD) },
        { source: ANTHROPIC, notices: readNotices(ANTHROPIC, ANTHROPIC_MD) },
        { source: GOOGLE, notices: readNotices(GOOGLE, GOOGLE_MD) },
      ],
      today: '2026-10-29',
    });
    expect(items.map((i) => `${i.id} ${i.date} ${i.shutDown ? 'shut' : 'scheduled'}`)).toEqual([
      'claude-opus-4-1 2026-08-05 shut',
      'claude-sonnet-4-5 2026-11-30 scheduled',
      'gemini-gemini-3.1-flash-lite-preview 2026-05-25 shut',
      'gpt-5-pro 2026-12-11 scheduled',
      'o1 2026-10-23 shut',
    ]);
  });

  it('never calls a model shut down while its vendor still says it is active', () => {
    const notices = [{ name: 'claude-x', date: '2026-01-01', stateAllows: false }];
    const items = matchShutdowns({
      models: [{ id: 'claude-x', providerId: 'anthropic' }],
      results: [{ source: ANTHROPIC, notices }],
      today: '2026-10-29',
    });
    expect(items[0]!.shutDown).toBe(false);
  });

  it('trusts only this morning’s report', () => {
    const report = {
      schemaVersion: SHUTDOWN_CHECK_SCHEMA_VERSION,
      checkedAt: '2026-10-29T11:00:00Z',
      sources: [],
      items: [],
    };
    expect(isFreshShutdownReport(report, new Date('2026-10-29T12:00:00Z'))).toBe(true);
    expect(isFreshShutdownReport(report, new Date('2026-11-02T12:00:00Z'))).toBe(false);
    expect(isFreshShutdownReport(undefined, new Date())).toBe(false);
  });
});

// Mistral renders its header and its rows as two separate tables, writes US
// dates, and puts deprecation and retirement in one cell.
const MISTRAL_HTML = `
<table><thead><tr><th>Model</th><th>Version</th><th>API</th><th>Deprecation Retirement</th><th>Alternative</th></tr></thead></table>
<table><tbody>
<tr><td>Z.ai GLM 5.2 ↗</td><td>5.2</td><td>zai-glm-5-2</td><td>9/29/2026 10/31/2026</td><td>Z.ai GLM 5.3</td></tr>
<tr><td>Mistral Medium 3 ↗</td><td>25.05</td><td>mistral-medium-2505</td><td>5/22/2026 8/31/2026</td><td>Mistral Medium 3.5</td></tr>
<tr><td>Codestral ↗</td><td>25.01</td><td>codestral-2501</td><td>11/6/2025 11/30/2025</td><td>Codestral</td></tr>
<tr><td>Codestral ↗</td><td>24.05</td><td>codestral-2405</td><td>12/2/2024 6/16/2025</td><td>Codestral</td></tr>
<tr><td>Mistral Next ↗</td><td></td><td></td><td></td><td>Mistral Large 3</td></tr>
</tbody></table>`;

const COHERE_MD = `
| Shutdown Date | Deprecated Model | Deprecated Model Price | Recommended Replacement |
| ------------- | ---------------- | ---------------------- | ----------------------- |
| 2025-04-30 | \`rerank-english-v2.0\` | \\$1.00 / 1K searches | \`rerank-v3.5\` |
`;

describe('the shut-down check, beyond the first three vendors', () => {
  it('reads ISO and US dates, and the last of several in one cell', () => {
    expect(parseDate('2025-04-30')).toBe('2025-04-30');
    expect(parseDate('8/31/2026')).toBe('2026-08-31');
    expect(parseDate('13/1/2026')).toBeNull();
    expect(readNotices(COHERE, COHERE_MD)).toEqual([
      { name: 'rerank-english-v2.0', date: '2025-04-30', stateAllows: true },
    ]);
  });

  it('carries a header-only table onto the rows that follow it, and skips rows with no date', () => {
    const notices = readNotices(MISTRAL, MISTRAL_HTML);
    expect(notices.map((n) => `${n.name}|${n.version}|${n.date}`)).toEqual([
      'Z.ai GLM 5.2|5.2|2026-10-31',
      'Mistral Medium 3|25.05|2026-08-31',
      'Codestral|25.01|2025-11-30',
      'Codestral|24.05|2025-06-16',
    ]);
  });

  it('matches Mistral by display name, and a repeated name only with its version', () => {
    const items = matchShutdowns({
      models: [
        { id: 'mistral-mistral-medium-3', providerId: 'mistral', displayName: 'Mistral Medium 3' },
        { id: 'mistral-codestral-2508', providerId: 'mistral', displayName: 'Codestral 25.08' },
        { id: 'mistral-codestral-2501', providerId: 'mistral', displayName: 'Codestral 25.01' },
        // Mistral's hosted copy of another lab's model is not that lab's model.
        { id: 'zai-glm-5.2', providerId: 'zai', displayName: 'Z.ai GLM 5.2' },
      ],
      results: [{ source: MISTRAL, notices: readNotices(MISTRAL, MISTRAL_HTML) }],
      today: '2026-10-29',
    });
    expect(items.map((i) => `${i.id} ${i.vendorName} ${i.shutDown ? 'shut' : 'scheduled'}`)).toEqual([
      'mistral-codestral-2501 Codestral (25.01) shut',
      'mistral-mistral-medium-3 Mistral Medium 3 (25.05) shut',
    ]);
  });
});
