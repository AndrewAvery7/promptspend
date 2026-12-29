---
slug: mcp
title: LLM pricing MCP server for Claude Code and Cursor | PromptSpend
description: Give Claude Code, Cursor, Windsurf or any MCP client current LLM prices with the source and check date on each, plus monthly cost estimates. Free, no API key.
heading: LLM pricing MCP server for coding agents
updated: 2026-12-14
---

To give a coding agent current AI model prices, add the PromptSpend MCP server: `claude mcp add promptspend -- npx -y @promptspend/mcp`. It is free and needs no API key or account, and every price it returns names the vendor page it was read from and the date it was last confirmed, so the agent can say "as of this date, per this page" instead of repeating a bare number.

## Install

In Claude Code, running locally:

```bash
claude mcp add promptspend -- npx -y @promptspend/mcp
```

Or with nothing to install, from the hosted server:

```bash
claude mcp add --transport http promptspend https://promptspend.dev/mcp
```

In Claude.ai or ChatGPT, add `https://promptspend.dev/mcp` as a custom connector. In Cursor, Claude Desktop, Windsurf or Grok Build, add it to `mcp.json`:

```json
{ "mcpServers": { "promptspend": { "command": "npx", "args": ["-y", "@promptspend/mcp"] } } }
```

## What the three tools answer

- `get_price`: what a model costs and how far to trust the figure. With `as_of`, what PromptSpend published for it on a past day, which is useful for checking an old invoice.
- `estimate_cost`: what a described workload will cost per month on each model you name, using the same cost engine as the [calculator](/). It counts what hand-rolled estimates miss: chat history re-sent on every turn, cache writes priced above input, long-context tiers, billable reasoning tokens and separately priced output. With `usage`, it prices measured totals such as a month from a usage export.
- `find_cheaper`: cheaper models to test. These are candidates, never a recommendation, and the answer says so.

## What a price looks like

A `get_price` answer for gpt-5 on August 3, 2026:

```json
{
  "model": "gpt-5",
  "input_per_million_usd": 1.25,
  "output_per_million_usd": 10,
  "provenance": {
    "source": "vendor",
    "last_verified": "2026-08-03",
    "disputed": false,
    "verified_url": "https://developers.openai.com/api/docs/pricing"
  }
}
```

When two sources disagree and no one has settled it, the answer is marked `disputed` with both figures rather than quietly picking one.

## What it costs your context

The server adds about 900 tokens to every turn: three tools with short descriptions, held under a budget of 1,200 that every build checks. If you would rather pay nothing until a price question comes up, the same catalog is also an [Agent Skill](https://github.com/AndrewAvery7/promptspend/tree/main/skills).

## What it will not do

- **Pass off an old price as current.** The catalog is fetched, not bundled. If it cannot be reached, a copy at most 24 hours old is used and every answer says so; after that the tools return an error instead of an old number.
- **Benchmark models.** It has no quality, latency or speed data.
- **Send telemetry.** Neither the npm package nor the hosted server sends analytics, and neither stores your tool arguments. The hosted server sits behind Cloudflare, whose request log keeps the time, address, headers and connection details such as an IP address for up to seven days. Run the npm package if a workload description should never leave your machine.
- **Quote your negotiated rate.** Prices are standard-tier, global-endpoint list prices in US dollars. Regional premiums, priority tiers, tool-call fees, fine-tuning and committed-use discounts are not included.

## Also

- The same prices over plain HTTP: the [free pricing API](/api/).
- How each price is gathered and checked: [How PromptSpend checks prices](/about/).
- The package on [npm](https://www.npmjs.com/package/@promptspend/mcp) and the code on [GitHub](https://github.com/AndrewAvery7/promptspend), MIT licensed.
- Listed in the [official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=promptspend), on [Glama](https://glama.ai/mcp/connectors/io.github.AndrewAvery7/promptspend), and in OptimNow's [FinOps MCP registry](https://github.com/OptimNow/finops-mcp-resources/blob/main/servers/INDEX.md) under AI Cost & FinOps Knowledge.
