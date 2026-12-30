---
slug: get-warned-when-a-model-changes-price-or-is-retired
title: Get Warned When an LLM Changes Price or Is Retired
description: Four ways to hear about an LLM price change or retirement before your bill or build does, from a failing CI check to an email digest. All free, no account.
published: 2026-12-02
category: how-to
---

How do you find out that a model your code calls just changed price, or is
being retired, before the invoice or a failing request tells you? Put a check
where you already look: your CI, your inbox or your feed reader. PromptSpend
re-checks list prices against the vendors' own pages every morning, and
offers four free ways to hear about a change. None needs an account.

## Why this goes unnoticed

A model id is a string in your code. Nothing about it changes when the vendor
changes the rate behind it, ends a promotional price or announces a
retirement date. The usual ways teams find out are a cost spike at the end of
the month or an error from a model that no longer answers. Both arrive after
the damage.

## 1. Fail the build: the GitHub Action

The [PromptSpend price check](https://github.com/AndrewAvery7/promptspend/tree/main/github-action)
works like a package lockfile, but for rates. Its first run records the rates
in force today for each model your project calls, in `promptspend.lock.json`.
You commit that file. Every run after that compares it with the live catalog
and fails, showing the old and new rate, when one moved or the vendor retired
the model.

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

With no inputs it scans your tracked source files for quoted model ids, so a
word in a comment never counts. You can also name the models yourself. To
accept a change, run it once with `update: true` and commit the new lockfile.

It compares input, output, cache read, cache write, the batch discount and
any long-context tier. An alias is checked as the model it routes to, since
that is what bills. A model the catalog does not list is reported, never
priced.

## 2. An email digest or a browser notification

On [promptspend.com](https://promptspend.com/#data), the Data & Alerts tab
offers an email digest and browser push. Either can watch the whole catalog
or only the models you pick. Email is double opt-in with one-click
unsubscribe, and stores your address, the models you follow and the date you
asked; nothing else.

## 3. A feed

Every price change is published to an Atom feed at
`https://promptspend.com/feed.xml`, for any feed reader or chat integration
that reads one.

## 4. Ask from your editor or agent

The [PromptSpend MCP server](https://www.npmjs.com/package/@promptspend/mcp)
and the VS Code extension show the current rate, with its source and the date
it was confirmed, where you are already working. That won't wake you up when a
price moves, but it does mean the number you check before you choose a model
is today's.

## What it will not do

It reports list prices, not your negotiated rate or your actual bill. A
disputed price (two sources that disagree) is shown as a warning rather than
quietly resolved
([three cases from 2026](https://promptspend.com/writing/llm-vendor-docs-disagree-2026/)
where the two sources were the same vendor), and a model that is only priced by a community feed is
labeled as such. Every price in the catalog links to the vendor page it was
read from, so you can check any warning yourself.
