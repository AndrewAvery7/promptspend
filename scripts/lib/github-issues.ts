/**
 * Carries out what rolling-issue.ts decided, through the `gh` command every
 * workflow here already has. Needs GH_TOKEN with `issues: write`, and GH_REPO.
 */
import { execFileSync } from 'node:child_process';
import { planIssue, type IssueAction, type OpenIssue, type RollingIssue } from './rolling-issue';

export type RunGh = (args: readonly string[], input?: string) => string;

const runGh: RunGh = (args, input) =>
  execFileSync('gh', [...args], { encoding: 'utf8', ...(input !== undefined ? { input } : {}) });

/**
 * Our open issue with exactly this title. Only one a bot opened counts: this
 * repository is public, and anybody can open an issue with the same title.
 * Listed rather than searched, because GitHub's search lags behind by minutes
 * and two runs close together would each open one.
 */
export function findOpen(title: string, gh: RunGh = runGh): OpenIssue | undefined {
  const issues = JSON.parse(
    gh(['issue', 'list', '--state', 'open', '--limit', '200', '--json', 'number,title,body,author']),
  ) as (OpenIssue & { author?: { is_bot?: boolean } })[];
  return issues.find((issue) => issue.title === title && issue.author?.is_bot === true);
}

export function syncIssue(issue: RollingIssue, options: { dryRun?: boolean; gh?: RunGh } = {}): IssueAction {
  const gh = options.gh ?? runGh;
  const action = planIssue(issue, findOpen(issue.title, gh));
  if (options.dryRun) {
    console.log(`[dry run] ${issue.title}: ${action.type}`);
    if ('body' in action) console.log(action.body);
    return action;
  }
  if (action.type === 'create') {
    const labels = issue.labels.flatMap((label) => ['--label', label]);
    gh(['issue', 'create', '--title', issue.title, '--body-file', '-', ...labels], action.body);
  } else if (action.type === 'update') {
    const number = String(action.number);
    gh(['issue', 'edit', number, '--body-file', '-'], action.body);
    if (action.comment) gh(['issue', 'comment', number, '--body-file', '-'], action.comment);
  } else if (action.type === 'close') {
    gh(['issue', 'close', String(action.number), '--comment', action.comment]);
  }
  console.log(`${issue.title}: ${action.type}, ${issue.items.length} item(s)`);
  return action;
}
