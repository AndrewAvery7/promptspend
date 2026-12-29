---
slug: claude-vs-gpt-price-per-million-tokens
title: Claude vs GPT: Price per Million Tokens
description: Claude and GPT list prices side by side at each level, from small to flagship, and four billing rules that can make the same list price cost more.
published: 2026-12-29
category: pricing
image: /writing/claude-vs-gpt-price-per-million-tokens/cover.png
imageAlt: Cover titled Claude vs GPT, price per million tokens, showing three matched levels, small, everyday and flagship, side by side
---

Compare Claude and GPT level by level, not brand against brand. Both companies sell a small model, an everyday model and a flagship, and the gap between levels is far bigger than the gap between the companies. This table shows each level at today's list prices.

[[pairs: claude-haiku-5-5 vs gpt-6-luna, claude-sonnet-5-6 vs gpt-6.2-sol, claude-fable-5-2 vs gpt-6.3-astra]]

Input is what the model reads: your instructions, your question and the chat so far. Output is what it writes. Output costs more, so an app that writes long answers should compare the second number first.

## The models between those levels

Each company also sells models that have no direct match. Claude Opus 5.6 sits between the everyday model and the flagship. GPT-6.1 Terra sits between the small model and the everyday one.

[[prices: claude-opus-5-6, gpt-6.1-terra]]

Blended means three parts input to one part output, which is close to how many apps use a model. You can see [every Claude price](/providers/anthropic/) and [every OpenAI price](/providers/openai/) on one page each.

## Four rules that change the real price

Two models with the same list price can still cost you different amounts. The billing rules below were read on [Anthropic's](https://platform.claude.com/docs/en/about-claude/pricing) and [OpenAI's](https://developers.openai.com/api/docs/pricing) own pages on December 29, 2026.

### Long requests

Some models charge more once a single request passes a size limit, and the higher price then covers the whole request. The limit is not the same everywhere: OpenAI lists 272,000 input tokens for GPT-6.2 Sol, and Anthropic lists 100,000 for Claude Haiku 5.5. Anthropic charges Claude Sonnet 5.6 the same rate at any length. If you send whole books or large codebases, this matters more than the list price.

### Caching

Both companies charge much less for input they have already seen, and both charge extra to store it the first time. It pays off when the same long instructions go out again and again. It costs you money when they do not.

### Hidden reasoning

Models from both companies can think before they answer, and both bill that thinking as output. Two models can write the same visible answer and send very different bills. The only way to know is to run your own prompts and read the usage numbers.

### Work that can wait

Both companies sell batch processing at half the list price, in exchange for a later answer. For reports, tagging and overnight jobs, that is a bigger saving than switching companies.

## The same text is not the same number of tokens

A token is a piece of a word, and each company cuts text its own way. The same page can be more tokens on one than on the other, so equal prices per token do not mean equal prices per page. Paste a sample of your own text into the [token counter](/token-counter/) before you decide.

## What one coding session costs on each

List prices are hard to picture, so here is a job: a coding agent working through 12 steps. The [plan or API page](/subscription-or-api/) describes the session in full.

[[coding-day: claude-haiku-5-5, gpt-6-luna, claude-sonnet-5-6, gpt-6.2-sol, claude-opus-5-6, claude-fable-5-2, gpt-6.3-astra]]

## So which should you pick?

When two models at the same level cost about the same, price should not decide it. Try both on 20 real examples from your own work, count how many answers you would accept, and divide the cost by that number. A model that gets it right the first time is often the cheaper one.

For a full comparison of two models, with monthly bills for three kinds of work, see the [head-to-head pages](/compare/). To use your own numbers, open [the calculator](/).
