---
slug: github-action
title: Fail a PR when an LLM your code calls changes price | PromptSpend
description: A free GitHub Action that checks LLM API prices on every pull request and fails when a model your code calls changes price or is retired. No key, no account.
heading: Check LLM prices on every pull request
updated: 2026-12-02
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

## Settings

- `models`: model ids to watch, separated by commas or new lines. Default: scan the repository.
- `lockfile`: where the recorded rates live. Default: `promptspend.lock.json`. Commit it.
- `fail-on`: `change` (a recorded rate moved), `retired` (the vendor retired the model), both, or `none` to report without failing. Default: both.
- `update`: set to `true` to rewrite the lockfile with today's rates and pass. This is how you accept a price change.

Every run writes a table of the models it checked to the job summary.

## What it compares

- **The rates in force today**: input, output, cache read, cache write, the batch discount and any long-context tier. A promotional rate counts while it runs, so a promotion ending is reported as a change, because it is one to your bill.
- **An alias as the model it routes to**, since that is what you are billed for.
- **A model PromptSpend does not list** is reported, never priced. A legacy model or a disputed price is a warning, not a failure.

## Accepting a change

Run the workflow once with `update: true` (for example from a manual `workflow_dispatch` run) and commit the rewritten lockfile, or delete the lockfile and let the next run write a fresh one.

## What it does not do

It watches the rates themselves. It does not estimate how a change to a prompt moves your token bill; for what a workload costs per month, use the [calculator](/) or the `estimate_cost` tool in the [MCP server](/mcp/). It needs no account or key and sends nothing about your code: each run is one read of the public catalog.

The source and full reference are on [GitHub](https://github.com/AndrewAvery7/promptspend/tree/main/github-action). Other ways to hear about a change: [price alerts](/alerts/).
