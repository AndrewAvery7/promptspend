---
slug: api
title: Free LLM pricing API: model prices as JSON, no key | PromptSpend
description: Current input, output and cache prices for every model PromptSpend tracks, as JSON or CSV. No key, no account, open to browsers, re-checked every morning.
heading: Free API for current LLM prices
updated: 2026-12-29
---

For current LLM API prices in your own code or dashboard, call `https://promptspend.dev/v1/prices`. It returns every tracked model's input, output and cache rates in US dollars per million tokens as JSON, with no key and no account, and each row carries the date its price was last confirmed.

## Try it

```bash
curl https://promptspend.dev/v1/prices
```

It works from a browser too: every endpoint is open to requests from any site (CORS).

## Endpoints

- `GET /v1/prices`: one flat row per model: its rates, where they were read and when they were confirmed.
- `GET /v1/prices.csv`: the same rows as CSV, for a spreadsheet.
- `GET /v1/models`: every model in full, with context window, tokenizer, capabilities and where each price came from.
- `GET /v1/models/{id}`: one model, or a 404 if the id is unknown.
- `GET /v1/models/{id}/history`: every recorded price change for one model, oldest first.
- `GET /v1/changes?since=2026-12-01`: what changed since a day, newest first. Add `&change=price` for vendor repricing alone.
- `GET /v1/providers`: every provider, with how many models it publishes.
- `GET /v1/health`: whether the API can currently read and check the catalog.
- `GET /badge/{id}.svg`: an embeddable badge with one model's price and its confirmation date.
- `GET /openapi.json`: the OpenAPI 3.1 description of all of it.

`/v1/prices`, `/v1/prices.csv` and `/v1/models` accept `?provider=` (for example `anthropic`), `?status=` (`current`, `legacy` or `deprecated`) and `?aliases=include`. Routing aliases are left out by default, so one model you can buy is never counted twice. A parameter an endpoint does not have is ignored, and the answer says so in `warnings`.

## One row

As returned on December 2, 2026:

```json
{
  "id": "claude-sonnet-5-5",
  "provider": "anthropic",
  "displayName": "Claude Sonnet 5.5",
  "input": 2,
  "output": 10,
  "cachedInput": 0.1,
  "cacheWrite": 2.5,
  "contextWindow": 1000000,
  "maxOutput": 128000,
  "status": "current",
  "lastVerified": "2026-12-02",
  "promotionalUntil": null
}
```

That is the short version; the [full field list](https://promptspend.dev/#fields) also has the price's `source`, `needsReview`, `lastChanged` and `hasLongContextRates`.

`promotionalUntil` is set when a rate is a time-limited promotion, so a dashboard can show when the price goes back up.

## For a dashboard

The catalog is rebuilt every morning, so fetching once a day and caching the result is enough. Filter on `status=current` to leave out retired models. Show `lastVerified` next to each price: it tells your readers how fresh the number is.

## Limits, errors and changes

Fair use is 120 requests a minute from one address, then a 429 answer that says how long to wait. Errors are JSON with a fixed `code` your program can branch on. Within version 1, fields are added but never removed or renamed, and anything that has to go is announced 90 days ahead in the [API changelog](https://promptspend.dev/#stability). Whether it is up right now: [service status](https://promptspend.dev/status).

## License and credit

Answers are released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): use them for anything, including commercially, and credit PromptSpend wherever you show or republish them, for example "Prices: PromptSpend (promptspend.com)". The whole catalog and its price history are also plain files on the [open data page](/data/).

## What the prices are

Standard-tier, global-endpoint list prices in US dollars, per million tokens. Regional and data-residency premiums, priority tiers, server-side tool fees and negotiated discounts are not included. They are list prices, not a quote: check the vendor before committing money to a number.

## Also

- In a coding agent instead: the [MCP server](/mcp/).
- Hear about a change instead of polling: [price alerts](/alerts/).
- Full reference: [promptspend.dev](https://promptspend.dev).
