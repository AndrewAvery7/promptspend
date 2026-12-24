---
slug: cheapest-llm-api
title: What Is the Cheapest LLM API? December 2026 Prices
description: Amazon Nova Micro is the cheapest LLM API at list price, $0.035 in and $0.14 out per million tokens. 141 models from 23 labs compared, prices as of Dec 21.
published: 2026-12-21
category: cost-guide
image: /writing/cheapest-llm-api/cover.png
imageAlt: Bar chart of the cost of 10,000 typical requests on the cheapest current model from each of ten major labs, at list prices confirmed December 21, 2026: Amazon Nova Micro $1.40, Mistral Ministral 3 3B $2.50, Microsoft Phi-4-mini $3.00, Alibaba Qwen 4 35B A3B $3.00, Meta Muse Ember 1.1 $3.15, OpenAI GPT-6 Luna $4.50, Anthropic Claude Haiku 5.5 $4.50, DeepSeek V4.1 Flash $12.00 at peak-hour rates, Google Gemini 3.1 Flash Lite $12.50, xAI Grok 4.20 $37.50
---

The cheapest LLM API at list price today is Amazon Nova Micro, at $0.035 per million input tokens and $0.14 per million output tokens. Among the three best-known labs, OpenAI's GPT-6 Luna and Anthropic's Claude Haiku 5.5 tie at $0.10 in and $0.50 out, and Google's cheapest current model, Gemini 3.1 Flash Lite, costs $0.25 in and $1.50 out. Every price below was last confirmed on December 21, 2026.

That answer comes from PromptSpend's live catalog of 141 current general-purpose models from 23 labs. At the other end, GPT-5.5 Pro charges $30 in and $180 out, so the same request costs about a thousand times more on it than on Nova Micro. This article lists the cheapest models overall and the cheapest from each major lab, then covers the discounts that lower prices further and the costs a per-token price doesn't show.

## How we compared prices

A model's price has two parts: what you pay per million tokens you send (input) and per million tokens it writes back (output). To rank models on one number, we use a blended price that weights input three to one over output, because most requests send more than they receive. A request with 2,000 tokens in and 500 out is a typical shape: a prompt with some context, and a reply of about 375 words.

The rules for this comparison:

1. Standard pay-as-you-go list prices in US dollars, short-context tier.
2. Current models only. Retired and legacy models are left out, and so are specialized models that need special approval, such as OpenAI's healthcare and cybersecurity variants.
3. No caching, batch discounts or limited-time promotions in the main ranking. Those come later, because they change the answer.
4. Every price carries its source and the date it was last confirmed, as shown on each model's page at [promptspend.com/models](https://promptspend.com/models/).

## The 10 cheapest LLM APIs right now

| Model          | Lab       | Input $/M | Output $/M | Blended $/M | Context window |
| -------------- | --------- | --------: | ---------: | ----------: | -------------: |
| Nova Micro     | Amazon    |     0.035 |       0.14 |       0.061 |           128K |
| Ministral 3 3B | Mistral   |      0.10 |       0.10 |       0.100 |           262K |
| Nova Lite      | Amazon    |      0.06 |       0.24 |       0.105 |           300K |
| Hy4 Flash      | Tencent   |      0.07 |      0.281 |       0.123 |             1M |
| Phi-4-mini     | Microsoft |     0.075 |       0.30 |       0.131 |           131K |
| Qwen 4 35B A3B | Alibaba   |      0.06 |       0.36 |       0.135 |             1M |
| Muse Ember 1.1 | Meta      |      0.07 |       0.35 |       0.140 |             1M |
| Ministral 3 8B | Mistral   |      0.15 |       0.15 |       0.150 |           262K |
| Step 3.5 Flash | StepFun   |      0.10 |       0.30 |       0.150 |           256K |
| Mistral 5 Nano | Mistral   |     0.105 |       0.30 |       0.154 |             1M |

All prices last confirmed December 21, 2026.

The bottom of the market is crowded: these ten models come from seven labs and sit within about ten cents of each other on the blended price. Ministral 3 3B and 8B charge the same rate for input and output, which makes them unusually cheap for jobs that write long answers. And four of the ten accept about a million tokens of context, so a low price doesn't force you onto a short prompt.

One caution: Amazon's Nova Micro and Nova Lite prices in PromptSpend come from the LiteLLM open-source price list and were then checked against Amazon's Bedrock pricing page. Those figures are for the US East (N. Virginia) region, and Bedrock prices can differ by region, so check the one you plan to use.

## The cheapest model from each major lab

Most teams start with a lab they already know. Here is the lowest-priced current model from each of ten major labs, with the cost of 10,000 typical requests (2,000 tokens in, 500 out each).

| Lab       | Cheapest current model           | Input $/M | Output $/M | 10,000 requests |
| --------- | -------------------------------- | --------: | ---------: | --------------: |
| Amazon    | Nova Micro                       |     0.035 |       0.14 |           $1.40 |
| Mistral   | Ministral 3 3B                   |      0.10 |       0.10 |           $2.50 |
| Microsoft | Phi-4-mini                       |     0.075 |       0.30 |           $3.00 |
| Alibaba   | Qwen 4 35B A3B                   |      0.06 |       0.36 |           $3.00 |
| Meta      | Muse Ember 1.1                   |      0.07 |       0.35 |           $3.15 |
| OpenAI    | GPT-6 Luna                       |      0.10 |       0.50 |           $4.50 |
| Anthropic | Claude Haiku 5.5                 |      0.10 |       0.50 |           $4.50 |
| DeepSeek  | DeepSeek V4.1 Flash (peak hours) |      0.30 |       1.20 |          $12.00 |
| Google    | Gemini 3.1 Flash Lite            |      0.25 |       1.50 |          $12.50 |
| xAI       | Grok 4.20                        |      1.25 |       2.50 |          $37.50 |

All prices last confirmed December 21, 2026. DeepSeek charges half these rates outside its peak hours (peak is 01:00 to 04:00 and 06:00 to 10:00 UTC, Monday to Friday).

The math for one row, so you can check it: 10,000 requests send 20 million input tokens and receive 5 million output tokens. For GPT-6 Luna that is 20 × $0.10 plus 5 × $0.50, or $2 plus $2.50, which makes $4.50.

DeepSeek, long known as the budget option, is no longer near the bottom: its cheapest current model costs more than eight times as much as Nova Micro per request at peak-hour rates, and about four times as much off-peak. And xAI's cheapest current model, Grok 4.20, costs more than eight times as much as OpenAI's and Anthropic's cheapest.

## Discounts that push the floor lower

Most workloads can pay less than list price, through cached input, batch processing or a promotion.

Cached input is the biggest of the three when many requests repeat the same opening text, such as a long system prompt. Most vendors charge far less for the repeated part, and the cuts are steep at the low end:

- Meta Muse Ember 1.1: $0.002 per million cached input tokens, against $0.07 normally (97% off).
- DeepSeek V4.1 Flash: $0.006 cached, against $0.30 at peak hours (98% off; both rates halve off-peak).
- Claude Haiku 5.5 and GPT-6 Luna: $0.01 cached, against $0.10 (90% off). Anthropic also charges for writing to the cache, at $0.125 per million tokens for five-minute caching.

Say 1,500 of the 2,000 input tokens in our typical request are a repeated system prompt. On Claude Haiku 5.5, a million requests then cost about $315 instead of $450, before cache-write charges. On DeepSeek V4.1 Flash, at peak-hour rates, the same change takes a million requests from $1,200 to $759.

Batch processing is the second. OpenAI and Anthropic both take 50% off requests you submit as a batch and collect later. That puts GPT-6 Luna and Claude Haiku 5.5 at $0.05 in and $0.25 out, about $2.25 for our 10,000 requests, cheaper than every model in the main table except Nova Micro.

The third is a promotion. Several labs are running introductory prices right now, each with an end date:

| Model                   | Promo price (in / out) | Price after the promo (in / out) | Promo ends                       |
| ----------------------- | ---------------------: | -------------------------------: | -------------------------------- |
| Upstage Solar Mini 4.5  |          $0.03 / $0.12 |                    $0.10 / $0.40 | January 6, 2027                  |
| Google Gemini 3.8 Flash |          $0.75 / $3.75 |                    $1.50 / $7.50 | December 31, 2026                |
| Google Gemini 3.6 Flash |          $0.75 / $3.75 |                    $1.50 / $7.50 | December 31, 2026                |
| Tencent Hy4             |       $0.417 / $1.2505 |                  $0.834 / $2.501 | December 31, 2026 (Beijing time) |

All prices last confirmed December 21, 2026. Tencent states Hy4's promotion as 50% off its list price; the dollar figures are that discount applied.

Until January 6, Solar Mini 4.5 is the cheapest model in the catalog, at a blended $0.0525 per million tokens. After that its price more than triples. Plan budgets on the price after the promotion, and treat the promotion as a bonus.

## What a per-token price doesn't show

Four things can make a model with a low per-token price cost more than it looks.

1. Each lab splits text into tokens its own way. PromptSpend's estimates run from about 3.4 characters per token for DeepSeek to about 4 for Gemini, so the same text can count as roughly 18% more tokens on one model than another.
2. Jobs that write a lot change the order. Ministral 3 3B and Ministral 3 8B charge the same for output as for input. For a job that writes four times as many tokens as it reads, Ministral 3 3B becomes the cheapest model in the catalog, ahead of Nova Micro.
3. Long prompts cost more on some models. Claude Haiku 5.5's price rises to $0.50 in and $2.50 out once a request passes 100,000 tokens, and GPT-6 Luna's rises past 272,000. If you send long documents, check the long-context price, not the headline one.
4. If a small model gets an answer wrong and you have to retry or escalate to a larger one, you pay twice. Test your own prompts on two or three candidates before committing.

## How to find the cheapest model for your workload

1. Measure a real request: count the tokens your prompt sends and the tokens the reply uses.
2. Decide what the model must do well. A classifier or a short extraction job can run on the cheapest tier; hard reasoning may need a larger model.
3. Put your numbers in the [PromptSpend calculator](https://promptspend.com/), which prices them on every current model, including cached-input and long-context rates.
4. Shortlist three models at different prices and test them on 50 to 100 of your real inputs.
5. Before you launch, check for a free tier in the [free LLM API comparison](https://promptspend.com/free-tiers/), and keep an eye on the [price-change feed](https://promptspend.com/changes/), because prices move.

## FAQ

**What is the cheapest LLM API right now?**

At standard list price, Amazon Nova Micro, at $0.035 per million input tokens and $0.14 per million output tokens (confirmed December 21, 2026). Until January 6, 2027, Upstage's introductory price for Solar Mini 4.5, $0.03 in and $0.12 out, is lower still.

**Which is cheaper, OpenAI or Anthropic?**

At the low end they are tied: GPT-6 Luna and Claude Haiku 5.5 both cost $0.10 in and $0.50 out, with 90% off cached input and 50% off batch requests. Compare their other models model by model, because the tiers don't line up exactly.

**Is DeepSeek still the cheapest?**

Not anymore. DeepSeek V4.1 Flash costs $0.30 in and $1.20 out during peak hours, and about 40 current models are cheaper on the blended price. Off-peak, its rates halve to $0.15 and $0.60. Its cached-input price, $0.006, is still one of the lowest anywhere.

**How much does one AI request cost?**

For a typical request of 2,000 tokens in and 500 out, between $0.00014 on Nova Micro and $0.15 on GPT-5.5 Pro, at list prices confirmed December 21, 2026. The median current model charges about a third of a cent.

**How often do these prices change?**

Often. PromptSpend re-checks every price daily and records each change, with its date, on the [changes page](https://promptspend.com/changes/).

To compare every current model on your own numbers, with each price's source and the date it was last confirmed, visit [promptspend.com](https://promptspend.com/).
