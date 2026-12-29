/**
 * One GitHub issue per subject, whose text is always the current list.
 *
 * The daily jobs used to open an issue and then comment on it, and left it for
 * a person to close. #98 stayed open from August to December 2026 and gathered
 * 46 comments; by the end nobody could tell from it what was still wrong. So
 * the rule here is the coverage-gap report's:
 *
 *   something to say, no issue open -> open one
 *   something to say, issue open    -> rewrite its text to today's list
 *   nothing to say, issue open      -> close it
 *
 * Rewriting an issue notifies nobody, so an item that was not on the list
 * before also gets one comment. What was on the list is kept in the issue
 * itself, in an HTML comment at the end, so there is no state file to lose.
 *
 * Pure; scripts/lib/github-issues.ts runs the decision.
 */

export interface IssueItem {
  /** Stable across days. A changed key is announced again, which is how an
   *  item is escalated: `row` one day, `row!late` once it has waited too long. */
  key: string;
  /** One markdown table row or list line. */
  line: string;
  /** YYYY-MM-DD the item first appeared, kept in the issue so its age survives. */
  since?: string;
}

export interface RollingIssue {
  title: string;
  labels: readonly string[];
  /** Markdown above the list. */
  intro: string;
  /** Header lines printed directly above the items (a table's two rows, say). */
  header?: string;
  items: readonly IssueItem[];
  /** Markdown below the list. */
  outro: string;
  /** The comment left when the list empties and the issue closes. */
  resolved: string;
}

export interface OpenIssue {
  number: number;
  title: string;
  body: string;
}

export type IssueAction =
  | { type: 'none' }
  | { type: 'create'; body: string }
  | { type: 'update'; number: number; body: string; comment?: string }
  | { type: 'close'; number: number; comment: string };

const MARKER = /<!-- items: (.*?) -->/s;

/** GitHub turns `@name` into a notification for a stranger. Vendor and feed
 *  text reaches these issues, so none of it may name anybody. */
export function quiet(text: string): string {
  return text.replace(/@(?=[a-z0-9])/gi, '@\u200b');
}

/** Text from outside, safe inside one cell of a markdown table. */
export function cell(text: string): string {
  return quiet(text)
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\s+/g, ' ')
    .replace(/[\\|]/g, '\\$&')
    .trim();
}

function encodeKeys(items: readonly IssueItem[]): string {
  // `@` cannot occur in an encoded key, so it separates the date safely.
  return items.map((item) => encodeURIComponent(item.key) + (item.since ? `@${item.since}` : '')).join(' ');
}

/** The keys an issue already lists; none for one written before this existed. */
export function listedKeys(body: string): Set<string> {
  return new Set(listed(body).map(([key]) => key));
}

/** When each listed item first appeared, where the issue recorded it. */
export function listedSince(body: string): Map<string, string> {
  return new Map(listed(body).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

function listed(body: string): [string, string | undefined][] {
  const list = MARKER.exec(body)?.[1]?.trim();
  return (list ? list.split(' ') : []).map((entry) => {
    const [key, since] = entry.split('@');
    return [decodeURIComponent(key!), since];
  });
}

export function renderIssue(issue: RollingIssue): string {
  const list = [...(issue.header ? [issue.header] : []), ...issue.items.map((item) => item.line)].join('\n');
  return `${issue.intro}\n\n${list}\n\n${issue.outro}\n\n<!-- items: ${encodeKeys(issue.items)} -->\n`;
}

export function planIssue(issue: RollingIssue, open: OpenIssue | undefined): IssueAction {
  if (issue.items.length === 0) {
    return open ? { type: 'close', number: open.number, comment: issue.resolved } : { type: 'none' };
  }
  const body = renderIssue(issue);
  if (!open) return { type: 'create', body };
  const known = listedKeys(open.body);
  const fresh = issue.items.filter((item) => !known.has(item.key));
  if (fresh.length === 0) {
    return body.trim() === open.body.replace(/\r\n/g, '\n').trim()
      ? { type: 'none' }
      : { type: 'update', number: open.number, body };
  }
  const lines = [...(issue.header ? [issue.header] : []), ...fresh.map((item) => item.line)].join('\n');
  return {
    type: 'update',
    number: open.number,
    body,
    comment: `New on this list today:\n\n${lines}`,
  };
}
