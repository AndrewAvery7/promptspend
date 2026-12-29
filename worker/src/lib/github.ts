/**
 * The few GitHub calls this Worker makes, for the one repository it belongs to.
 *
 * Needs GITHUB_DISPATCH_TOKEN: fine-grained, this repository only, Actions and
 * Issues read/write.
 */

import type { Env } from '../env';

export type Fetch = typeof fetch;
export type GitHub = (path: string, init?: RequestInit) => Promise<Response>;

export function github(env: Env, token: string, fetchImpl: Fetch): GitHub {
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}`;
  return async (path, init = {}) => {
    const response = await fetchImpl(`${base}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        // GitHub refuses requests without one. Generic on purpose.
        'User-Agent': 'promptspend-alerts-worker',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!response.ok) {
      // The status and GitHub's message only: never the request headers.
      const detail = (await response.text()).slice(0, 200);
      throw new Error(`GitHub ${init.method ?? 'GET'} ${path} -> ${response.status} ${detail}`);
    }
    return response;
  };
}

export interface OpenIssue {
  number: number;
  title: string;
  updated_at?: string;
  pull_request?: unknown;
}

/** The open issue with exactly this title; a pull request that shares it is not one. */
export async function findOpenIssue(gh: GitHub, title: string): Promise<OpenIssue | undefined> {
  const open = (await (await gh(`/issues?state=open&per_page=100`)).json()) as OpenIssue[];
  return open.find((issue) => !issue.pull_request && issue.title === title);
}

export async function commentOnIssue(gh: GitHub, issue: number, body: string): Promise<void> {
  await gh(`/issues/${issue}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
}

export async function closeIssue(gh: GitHub, issue: number, body: string): Promise<void> {
  await commentOnIssue(gh, issue, body);
  await gh(`/issues/${issue}`, {
    method: 'PATCH',
    body: JSON.stringify({ state: 'closed', state_reason: 'completed' }),
  });
}
