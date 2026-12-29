import { describe, expect, it } from 'vitest';
import { syncIssue } from './github-issues';
import { cell, listedKeys, planIssue, renderIssue, type RollingIssue } from './rolling-issue';

const issue = (keys: string[]): RollingIssue => ({
  title: 'T',
  labels: ['pricing', 'needs-review'],
  intro: 'Intro.',
  header: '| a |\n| --- |',
  items: keys.map((key) => ({ key, line: `| ${key} |` })),
  outro: 'Outro.',
  resolved: 'All clear.',
});
const open = (keys: string[]) => ({ number: 7, title: 'T', body: renderIssue(issue(keys)) });

describe('a rolling issue', () => {
  it('opens when there is something to say, and closes when there is nothing left', () => {
    expect(planIssue(issue(['x']), undefined).type).toBe('create');
    expect(planIssue(issue([]), undefined)).toEqual({ type: 'none' });
    expect(planIssue(issue([]), open(['x']))).toEqual({ type: 'close', number: 7, comment: 'All clear.' });
  });

  it('comments only about what was not listed before', () => {
    const action = planIssue(issue(['x', 'y']), open(['x']));
    expect(action).toMatchObject({ type: 'update', number: 7 });
    if (action.type !== 'update') throw new Error('expected an update');
    expect(action.comment).toContain('| y |');
    expect(action.comment).not.toContain('| x |');
    // One dropped off: rewritten quietly.
    expect(planIssue(issue(['x']), open(['x', 'y']))).not.toHaveProperty('comment');
  });

  it('does nothing when the text has not changed, however GitHub stores its line endings', () => {
    const same = open(['x']);
    expect(planIssue(issue(['x']), { ...same, body: same.body.replace(/\n/g, '\r\n') })).toEqual({
      type: 'none',
    });
  });

  it('takes over an issue written before the list was recorded, announcing it once', () => {
    const old = { number: 7, title: 'T', body: 'Prose from 2026.' };
    expect(planIssue(issue(['x']), old)).toMatchObject({ type: 'update', comment: expect.any(String) });
  });

  it('round-trips any key', () => {
    const awkward = ['https://a.b/c?d=e f', 'x --> y', 'é|'];
    expect([...listedKeys(renderIssue(issue(awkward)))]).toEqual(awkward);
  });

  it('never notifies a stranger or breaks its table with outside text', () => {
    expect(cell('ping @octocat | now\nplease <!-- hi --> C:\\')).toBe(
      'ping @\u200boctocat \\| now please &lt;!-- hi --&gt; C:\\\\',
    );
  });
});

describe('carrying it out on GitHub', () => {
  const run = (wanted: RollingIssue, issues: unknown[]) => {
    const calls: { args: string; input?: string }[] = [];
    syncIssue(wanted, {
      gh: (args, input) => {
        calls.push({ args: args.join(' '), ...(input !== undefined ? { input } : {}) });
        return args[1] === 'list' ? JSON.stringify(issues) : '';
      },
    });
    return calls.slice(1);
  };

  it('opens with its labels, passing the text by stdin rather than the command line', () => {
    const [call] = run(issue(['x']), []);
    expect(call!.args).toBe('issue create --title T --body-file - --label pricing --label needs-review');
    expect(call!.input).toContain('| x |');
  });

  it('edits, then comments on what is new; closes with the reason', () => {
    const bot = { ...open(['x']), author: { is_bot: true } };
    expect(run(issue(['x', 'y']), [bot]).map((call) => call.args)).toEqual([
      'issue edit 7 --body-file -',
      'issue comment 7 --body-file -',
    ]);
    expect(run(issue([]), [bot]).map((call) => call.args)).toEqual(['issue close 7 --comment All clear.']);
  });

  it('ignores an issue somebody else opened under the same title', () => {
    const stranger = { ...open(['x']), author: { is_bot: false } };
    expect(run(issue(['x']), [stranger]).map((call) => call.args)[0]).toContain('issue create');
  });
});
