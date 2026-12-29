# PromptSpend price check

A GitHub Action that fails the build when an LLM your code calls **changes
price** or **is retired by its vendor**, using the
[PromptSpend](https://promptspend.com) catalog: list prices with a source and a
last-confirmed date on every row, re-checked every morning.

It works like a package lockfile, but for rates. The first run records the rates
in force today for each model your project calls, in `promptspend.lock.json`.
You commit that file. Every run after that compares it with the live catalog
and fails, with the old and new rate, when one moved.

```yaml
# .github/workflows/llm-prices.yml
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

With no inputs it scans the repository's tracked source files for quoted model
ids (`model="claude-sonnet-5"`), so a word in a comment never counts. Name the
models instead if you prefer:

```yaml
- uses: AndrewAvery7/promptspend/github-action@action-v1
  with:
    models: gpt-5, claude-sonnet-5
```

## What a pull request does to the bill

Commit a list of what your project runs, as `promptspend.workloads.json`:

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

A pull request that changes the file, say to another model, then gets one
comment, rewritten on each push:

> ## AI cost change: +$420/month (+38%)
>
> | Workload    | Before |  After |             Change |
> | ----------- | -----: | -----: | -----------------: |
> | Support bot | $1,105 | $1,525 | +$420/month (+38%) |
>
> Prices checked 2026-12-28, PromptSpend.

The job needs leave to write it, and `budget` is an optional limit in dollars a
month:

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

- Tokens are per request. Optional fields: `cachedInputTokens` (how many of the
  input tokens are read from cache) and `batch: true`.
- Both versions are priced at today's rates, so the figure is what the pull
  request does, not what a vendor did.
- Cache writes, tax and your own discounts are left out. A model that is not in
  the catalog is named and left out of both totals.
- GitHub gives a pull request from a fork a read-only token, so there the table
  is only in the job summary. The budget still applies.

_New in December 2026: it needs an `action-v1` tag from after that date._

## Inputs

| Input          | Default                      | What it does                                                                                             |
| -------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `models`       | _(scan the repository)_      | Model ids to watch, comma- or newline-separated, from [`/v1/models`](https://promptspend.dev/v1/models). |
| `lockfile`     | `promptspend.lock.json`      | Where the recorded rates live. Commit it.                                                                |
| `fail-on`      | `change,retired`             | `change` (a recorded rate moved), `retired` (the vendor retired the model), both, or `none` to report.   |
| `update`       | `false`                      | Rewrite the lockfile with today's rates and pass. This is how you accept a price change.                 |
| `workloads`    | `promptspend.workloads.json` | The committed workloads. Nothing happens when the default file does not exist.                           |
| `budget`       | _(none)_                     | Fail when the workloads cost more than this many US dollars a month.                                     |
| `comment`      | `true`                       | Post the cost change on the pull request. `false` keeps it to the job summary.                           |
| `github-token` | the workflow's own           | Reads the base branch's workloads and writes the comment. Sent to GitHub only.                           |
| `api`          | `https://promptspend.dev`    | The API origin.                                                                                          |

Outputs: `models`, `changed`, `retired` (comma-separated ids),
`lockfile-written`, and with a workload file `monthly-cost` and `monthly-change`
in US dollars. Every run also writes a table to the job summary.

## What it compares, and what it will not do

- **The rates in force today**: input, output, cache read, cache write, the
  batch discount and any long-context tier. A promotional rate counts while it
  runs, so a promotion ending is reported as a change, because it is one to
  your bill.
- **An alias is checked as the model it routes to**, since that is what bills.
- **A model PromptSpend does not list is reported, never priced.** A legacy
  model or a disputed price is a warning, not a failure.
- **No accounts, no PromptSpend key and no data sent**: one read of the public
  catalog. Your workloads are priced on the runner.
- **Names in the lockfile and workload file are checked before they are used**,
  because a pull request can change both. One that could not be a model id is
  ignored, so the outputs are safe to pass on.

To accept a change, run the workflow once with `update: true` (for example with
`workflow_dispatch`) and commit the rewritten lockfile, or delete the lockfile
and let the next run write a fresh one.
