---
slug: github-action
title: Fail a PR when an LLM your code calls changes price | PromptSpend
description: A free GitHub Action that checks LLM API prices on every pull request and fails when a model your code calls changes price or is retired. No key, no account.
heading: Check LLM prices on every pull request
updated: 2026-12-30
---

The PromptSpend price check is a free GitHub Action that fails a pull request or a scheduled build when a model your code calls changes price or is retired by its vendor. It works like a lockfile for rates: the first run records today's rates in `promptspend.lock.json`, you commit that file, and every run after compares it with the live catalog.

## Add it

Save this as `.github/workflows/llm-prices.yml`:

```yaml
name: LLM prices
on:
  pull_request:
  schedule:
    - cron: '0 13 * * 1' # Mondays, after the daily price check has run
jobs:
  prices:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: AndrewAvery7/promptspend/github-action@action-v1
```

With no settings, it scans your repository's tracked source files for quoted model ids such as `model="claude-sonnet-5"`, so a word in a comment never counts. To name the models yourself:

```yaml
- uses: AndrewAvery7/promptspend/github-action@action-v1
  with:
    models: gpt-5, claude-sonnet-5
```

## See what a pull request does to the bill

This part is optional. Without the file below, the check works exactly as it did before.

List what your project runs in `promptspend.workloads.json` and commit it. Tokens are per request:

```json
{
  "workloads": [
    {
      "name": "Support bot",
      "model": "claude-sonnet-5",
      "inputTokens": 3000,
      "outputTokens": 500,
      "requestsPerMonth": 100000
    }
  ]
}
```

Every run then reports what those workloads cost a month. A pull request that changes the file, say to another model, also gets one comment with the cost before, the cost after and the difference. The comment is rewritten on each push, so there is only ever one.

The job needs leave to write that comment. `budget` is an optional limit: the check fails when the workloads cost more than that many US dollars a month.

```yaml
jobs:
  prices:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - uses: AndrewAvery7/promptspend/github-action@action-v1
        with:
          budget: 2000
```

Both versions are priced at today's rates, so the figure is what the pull request does, not what a vendor did. Cache writes, tax and your own discounts are left out. A model PromptSpend does not list is named and left out of both totals. A pull request from a fork cannot be commented on, so there the table is only in the job summary; the budget still applies.

## Settings

- `models`: model ids to watch, separated by commas or new lines. Default: scan the repository.
- `lockfile`: where the recorded rates live. Default: `promptspend.lock.json`. Commit it.
- `fail-on`: `change` (a recorded rate moved), `retired` (the vendor retired the model), both, or `none` to report without failing. Default: both.
- `update`: set to `true` to rewrite the lockfile with today's rates and pass. This is how you accept a price change.
- `workloads`: the file that lists what you run. Default: `promptspend.workloads.json`. Nothing happens when that file does not exist.
- `budget`: fail when the workloads cost more than this many US dollars a month. It needs the workloads file. Default: no limit.
- `comment`: `false` keeps the cost change in the job summary only. Default: `true`.

Every run writes a table of the models it checked to the job summary.

## What it compares

- **The rates in force today**: input, output, cache read, cache write, the batch discount and any long-context tier. A promotional rate counts while it runs, so a promotion ending is reported as a change, because it is one to your bill.
- **An alias as the model it routes to**, since that is what you are billed for.
- **A model PromptSpend does not list** is reported, never priced. A legacy model or a disputed price is a warning, not a failure.

## Accepting a change

Run the workflow once with `update: true` (for example from a manual `workflow_dispatch` run) and commit the rewritten lockfile, or delete the lockfile and let the next run write a fresh one.

## What it does not do

It does not read your prompts or count their tokens. It prices the sizes and volumes you write in the workloads file, so a longer prompt changes the figure only when you change the file. To work out a workload first, use the [calculator](/) or the `estimate_cost` tool in the [MCP server](/mcp/). It needs no account or PromptSpend key and sends us nothing about your code or your workloads: each run is one read of the public catalog, and the sums are done on the runner.

The source and full reference are on [GitHub](https://github.com/AndrewAvery7/promptspend/tree/main/github-action). Other ways to hear about a change: [price alerts](/alerts/).
