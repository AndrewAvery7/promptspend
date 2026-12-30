---
slug: ai-support-chatbot-cost-per-month
title: How Much Does an AI Support Chatbot Cost per Month?
description: A support bot handling 1,000 chats a day costs $52 to $4,152 a month in API fees across nine current models, at list prices confirmed December 14, 2026.
published: 2026-12-14
updated: 2026-12-29
category: cost-guide
image: /writing/ai-support-chatbot-cost-per-month/cover.png
imageAlt: Bar chart of monthly API cost for a support chatbot handling 1,000 four-turn conversations a day, with and without prompt caching, on nine models: $51.90 for Claude Haiku 5.5 and GPT-6 Luna up to $4,152 for GPT-6.3 Astra
---

A customer support chatbot that handles 1,000 four-turn conversations a day costs between $51.90 and $4,152 a month in model API fees, depending on which model answers. The two cheapest of the nine models we priced, Claude Haiku 5.5 and GPT-6 Luna, land at $51.90; the popular mid-tier models, Claude Sonnet 5.5 and GPT-6.2 Sol, land at $1,038; and OpenAI's flagship, GPT-6.3 Astra, lands at $4,152. Every price below was confirmed against the vendor's own pricing page on December 14, 2026.

Those figures hold for one stated workload. Make the conversations longer or the instructions bigger and the bill moves more than most people expect, so below you'll find the workload, the math, and what to change if the number is too high.

## The workload we priced

This is the conversation we priced. It is close to a typical help-desk bot:

1. A system prompt of 2,000 tokens. That is the bot's instructions, tone rules and a short policy summary. Real support bots often carry more.
2. Four turns per conversation: the customer writes four times and the bot answers four times.
3. Each customer message is about 150 tokens (roughly 110 words).
4. Each bot reply is about 300 tokens (roughly 225 words).
5. 1,000 conversations a day, 30 days a month.
6. Standard list prices, no caching, no batch discount, no negotiated rates.

The estimates come from PromptSpend's cost estimator, using the [live price catalog](https://promptspend.dev/v1/models), and every row was then recomputed by hand.

## Where the tokens actually go

Across a four-turn chat the customer types about 600 tokens and the bot writes 1,200. The model still bills 11,300 input tokens per conversation, almost 19 times what the customer typed, because chat models keep no memory between calls. Every turn re-sends the system prompt and the whole conversation so far:

| Turn  | System prompt | Earlier messages | New message | Input billed |
| ----- | ------------: | ---------------: | ----------: | -----------: |
| 1     |         2,000 |                0 |         150 |        2,150 |
| 2     |         2,000 |              450 |         150 |        2,600 |
| 3     |         2,000 |              900 |         150 |        3,050 |
| 4     |         2,000 |            1,350 |         150 |        3,500 |
| Total |         8,000 |            2,700 |         600 |       11,300 |

Output is four replies of 300 tokens, 1,200 in total. Output costs five times as much as input on every model below except DeepSeek's, so those 1,200 tokens still make up about a third of the bill.

## Monthly cost on nine current models

| Model             | Price (input / output per 1M tokens) | Per conversation | Per month | Last confirmed |
| ----------------- | ------------------------------------ | ---------------: | --------: | -------------- |
| Claude Haiku 5.5  | $0.10 / $0.50                        |          $0.0017 |    $51.90 | 2026-12-14     |
| GPT-6 Luna        | $0.10 / $0.50                        |          $0.0017 |    $51.90 | 2026-12-14     |
| DeepSeek Flash    | $0.30 / $1.20                        |          $0.0048 |   $144.90 | 2026-12-14     |
| Gemini 4 Hydrogen | $1.50 / $7.50                        |          $0.0260 |   $778.50 | 2026-12-14     |
| Claude Sonnet 5.5 | $2.00 / $10.00                       |          $0.0346 |    $1,038 | 2026-12-14     |
| GPT-6.2 Sol       | $2.00 / $10.00                       |          $0.0346 |    $1,038 | 2026-12-14     |
| Gemini 4 Neon     | $3.00 / $15.00                       |          $0.0519 |    $1,557 | 2026-12-14     |
| Claude Opus 5.5   | $4.00 / $20.00                       |          $0.0692 |    $2,076 | 2026-12-14     |
| GPT-6.3 Astra     | $8.00 / $40.00                       |          $0.1384 |    $4,152 | 2026-12-14     |

![Bar chart of monthly API cost for a support chatbot handling 1,000 four-turn conversations a day, with and without prompt caching, across nine models, from $51.90 for Claude Haiku 5.5 and GPT-6 Luna to $4,152 for GPT-6.3 Astra](/writing/ai-support-chatbot-cost-per-month/monthly-cost.png)

Those bills use the prices of December 14, 2026. This table shows what the same vendors charge now, including Claude Sonnet 5.6 and Claude Opus 5.6, which came out after this was written. A bill moves in proportion: if both rates are unchanged, so is the monthly figure above.

[[prices: claude-haiku-5-5, gpt-6-luna, deepseek-deepseek-v4-flash, gemini-gemini-4-hydrogen, claude-sonnet-5-6, gpt-6.2-sol, gemini-gemini-4-neon, claude-opus-5-6, gpt-6.3-astra]]

Anthropic and OpenAI now price in matching pairs. Claude Haiku 5.5 and GPT-6 Luna both list at $0.10 in and $0.50 out, and Claude Sonnet 5.5 and GPT-6.2 Sol both list at $2 and $10. Inside each pair, price won't decide it; quality and latency on your own tickets will.

The gap from cheapest to most expensive is 80 times: the same thousand daily chats cost $51.90 on one model and $4,152 on another. Any of them is cheap enough to test, but at scale the tier you pick is most of the budget.

One naming note: DeepSeek's Flash model has a new version. DeepSeek's [pricing page](https://api-docs.deepseek.com/quick_start/pricing) now says requests to `deepseek-v4-flash` are served by DeepSeek-V4.1-Flash-1214 and billed at the same Flash price. PromptSpend's catalog lists it as DeepSeek V4.1 Flash.

## What prompt caching changes

Most of a support bot's input is the same on every call: the system prompt, plus the earlier turns that get re-sent. Prompt caching lets you pay a much lower rate for that repeated part. Here is the same workload if 70% of input tokens are served from the cache:

| Model             | No caching | With caching | Saving |
| ----------------- | ---------: | -----------: | -----: |
| Claude Haiku 5.5  |     $51.90 |       $33.09 |    36% |
| GPT-6 Luna        |     $51.90 |       $33.09 |    36% |
| DeepSeek Flash    |    $144.90 |       $75.13 |    48% |
| Gemini 4 Hydrogen |    $778.50 |      $440.35 |    43% |
| Claude Sonnet 5.5 |     $1,038 |      $637.98 |    39% |
| GPT-6.2 Sol       |     $1,038 |      $637.98 |    39% |
| Gemini 4 Neon     |     $1,557 |      $880.70 |    43% |
| Claude Opus 5.5   |     $2,076 |       $1,276 |    39% |
| GPT-6.3 Astra     |     $4,152 |       $2,552 |    39% |

The savings differ by vendor because caching has its own price list:

- Anthropic and OpenAI charge to write the cache. Anthropic bills a five-minute cache write at 1.25 times the base input price, and its own pricing page says that pays for itself after one cache read. OpenAI's 30-minute write is priced the same way, for example $2.50 per million tokens on GPT-6.2 Sol. The other 30% of the input is new on each turn, so our estimate bills it at the write price instead of the input price. That is why these models save less than Google's or DeepSeek's. (Corrected December 29, 2026: we had added one write charge per conversation on top of the input price, which made these six bills 9% to 10% too high.)
- Google's Gemini 4 models use implicit caching only. Google's page lists a context caching price ($0.15 per million on Neon, $0.075 on Hydrogen) and notes explicit caching is not supported, so there is no write charge to model.
- DeepSeek's cache hits are close to free. A cache hit on Flash costs $0.006 per million tokens at peak, a fiftieth of its normal input price, which is why it saves the most.

Caching only helps when the cached part is identical from call to call. Keep the fixed instructions at the very start of the prompt and put anything that changes, such as the customer's name or order details, after them.

## Discounts that do not apply to live chat

Two other discounts exist, but they rarely fit a live support bot because the customer is waiting for an answer:

- Batch processing: Anthropic's Batch API and OpenAI's Batch tier both charge half the standard rate, in exchange for results that come back later. That suits overnight work such as tagging yesterday's tickets or summarizing transcripts, not live replies.
- Off-peak and background rates: DeepSeek's off-peak prices are half its peak prices. OpenAI lists background requests on several GPT-6 models at 30% below standard for a two-hour completion window and 40% below for eight hours.

If your support operation has an offline side, such as quality review or ticket summaries, a batch tier can halve that part's cost while the live bot stays on standard pricing.

## What moves the number most

The model tier sets the scale. Within a tier, these change the bill most, biggest first:

1. Conversation length. Doubling the chat from four turns to eight more than doubles the cost, because every turn re-sends everything before it. On Claude Sonnet 5.5, the eight-turn version costs $2,508 a month instead of $1,038, 2.4 times as much.
2. System prompt size. Growing the instructions from 2,000 to 4,000 tokens raises the Sonnet 5.5 bill from $1,038 to $1,518 a month, because the extra 2,000 tokens are sent on every turn.
3. Reply length. Output tokens are the most expensive kind. Asking the bot to answer in 150 words instead of 225 cuts a third off the output bill.
4. Caching. A 36% to 48% reduction on this workload, as shown above.
5. Volume. Cost scales in a straight line: 10,000 chats a day costs ten times as much as 1,000.

A long system prompt and long conversations can cost more than moving up a tier. Trimming the instructions, and handing off to a human after a set number of turns, can save as much as switching to a cheaper model.

## How to estimate your own bot

1. Count your real system prompt in tokens, including any policy text or examples you paste in.
2. Pull a week of real conversations and take the median number of turns and the median message and reply length.
3. Enter those numbers in the [PromptSpend calculator](https://promptspend.com/), which accounts for re-sent history, cache writes and long-context pricing.
4. Compare two or three models from different tiers, then test quality on your own transcripts before committing.
5. Watch the [price-change feed](https://promptspend.com/changes/), because list prices move. Every model page shows the date its price was last confirmed.

## FAQ

**Is the model API the whole cost of a support chatbot?**

No. These figures cover only the model's token fees. A production bot usually adds a help-desk platform, any search or retrieval service it uses to look up answers, logging, and the engineering time to build and maintain it.

**Why do my real bills come out higher than a simple calculator says?**

Usually because the calculator multiplied one message by the price, ignoring that every turn re-sends the conversation. In our workload that difference is 600 tokens typed versus 11,300 billed.

**Which model is cheapest for a support chatbot right now?**

At list prices confirmed December 14, 2026, Claude Haiku 5.5 and GPT-6 Luna tie at $0.10 per million input tokens and $0.50 per million output tokens, $51.90 a month for this workload. Whether a small model answers your customers well enough is a quality question you have to test.

**How often do these prices change?**

Often enough to check before you commit. Every price in this article was confirmed against the vendor's page on December 14, 2026, and every change PromptSpend records appears, with its date, on the [changes page](https://promptspend.com/changes/).

**Does prompt caching work automatically?**

It depends on the vendor. Google's pricing page says its Gemini 4 models use implicit caching only. For other vendors, check how caching is switched on in their documentation, and confirm cache reads actually appear in your usage reports.

To price your own workload on every current model, each with its source and the date it was last confirmed, visit [promptspend.com](https://promptspend.com/). If you only want to test the idea first, the [free LLM API comparison](https://promptspend.com/free-tiers/) lists which providers let you start without paying, and their limits.
