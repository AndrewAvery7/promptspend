---
slug: why-did-my-openai-bill-go-up
title: Why Did My OpenAI Bill Go Up?
description: Ten common reasons an OpenAI API bill rises when your traffic has not, how to check each one in your usage data, and which fixes to try first.
published: 2026-12-29
category: how-to
image: /writing/why-did-my-openai-bill-go-up/cover.png
imageAlt: Checklist titled Why did my OpenAI bill go up, listing longer chats, hidden reasoning, long requests, cache writes, fast mode, tool fees and a changed model
---

Your traffic looks the same, but the bill is higher. The usual cause is that each request got bigger: longer chats, longer prompts, or hidden reasoning. A list price increase is the least likely reason. Start by comparing tokens per request, this month against last month.

Everything about OpenAI's billing rules below was read on OpenAI's own pages on December 29, 2026. The prices in the tables are filled in from our catalog and were current on {{date}}.

## First, find out which number moved

Open the usage page in your OpenAI account and compare two periods of the same length. Look at three things:

1. **Requests.** If this went up, you have more traffic, a retry loop, or a key being used somewhere you forgot.
2. **Input tokens per request.** If this went up, your prompts or chat histories got longer.
3. **Output tokens per request.** If this went up, the model is writing or thinking more.

If none of the three moved, the price per token did. That means a different model, a different speed setting, or fees for tools.

## 1. Your chats got longer

This is the one people miss most often. The model does not remember a chat. Your app sends the whole conversation again with every new question, and you pay to have it read again.

[[turns: gpt-6.2-sol | 1, 5, 10, 20, 40]]

The cost per question keeps climbing even though the questions stay the same size. If people like your app and talk to it for longer, the bill grows faster than your number of users.

**Fix:** keep only the last few turns, or replace older ones with a short summary.

## 2. The model is thinking more

Reasoning models write notes to themselves before they answer. You do not see those tokens, but OpenAI's [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) says they are billed as output. On GPT-6.2 Sol, output costs {{output gpt-6.2-sol}} per million tokens and input costs {{input gpt-6.2-sol}}, so extra thinking adds up fast.

The same guide says that GPT-5.6 models bring earlier reasoning back into later turns by default. That is more to read on every turn. Models before GPT-5.6 do not. For newer ones, check the guide.

**Fix:** look for reasoning tokens in the usage data of a few responses. If they outnumber the visible answer, try a lower reasoning effort and check that your answers stay good.

## 3. Some requests crossed the long-context line

OpenAI's [pricing page](https://developers.openai.com/api/docs/pricing) sets a higher rate for requests above 272,000 input tokens on several models. The higher rate covers the whole request, not only the part above the line. On GPT-6.2 Sol, input goes from {{input gpt-6.2-sol}} to {{long-input gpt-6.2-sol}} per million tokens.

**Fix:** log the size of your largest requests. Split or trim the ones near the line.

## 4. You are paying to write the cache

Prompt caching makes repeated input cheap to read. But OpenAI's [caching guide](https://developers.openai.com/api/docs/guides/prompt-caching) says that from GPT-5.6 on, writing to the cache costs 1.25 times the input price for the 30-minute cache and 2.5 times for the 12-hour cache. Earlier models had no write charge. If you moved from an older model and your prompts rarely repeat, you can pay the write charge and get little back.

Caching also needs the start of the prompt to match exactly, and at least 1,024 tokens. One changing line near the top, such as today's date, breaks it for everything after.

**Fix:** put the parts that never change first and the parts that change last. Then check that cached tokens appear in your usage data.

## 5. Somebody turned on fast mode

OpenAI's [fast mode](https://developers.openai.com/api/docs/guides/fast-mode) charges a higher price per token for quicker answers. It can be set for a whole project, so requests that never ask for it can still use it.

**Fix:** check the project settings as well as your code.

## 6. Tools have their own fees

Web search, file search and code containers are charged on top of tokens. On December 29, 2026, the pricing page listed web search at $10 per 1,000 calls, file search at $2.50 per 1,000 calls plus $0.10 a day for each gigabyte stored, and containers from $0.03 per 20-minute session. What a search finds is also fed to the model, and those tokens count too.

**Fix:** find out how many tool calls one user request sets off. An agent can make several without telling you.

## 7. Your data has to stay in one region

For models released on or after March 5, 2026, the pricing page adds 10% for regional processing. A newer model with the same list price can cost you more if your project uses a regional address.

**Fix:** use regional processing only where a rule or a contract requires it.

## 8. A different model is answering

Check the model name in your usage data, not in your code. A changed setting, a new default in a library, or a coworker's test can move traffic to a model that costs several times as much.

[[prices: gpt-6-luna, gpt-6.1-terra, gpt-6.2-sol, gpt-6.3-astra]]

**Fix:** set the model name in one place. If you call it from code, our [GitHub Action](/github-action/) can fail a build when a model you use changes price.

## 9. Retries and loops

When your code sends a request again after an error, you can end up paying for the same work twice. Agents can also get stuck and repeat a step.

**Fix:** cap the number of retries and the number of steps. Log both.

## 10. The price itself changed

This does happen, but rarely to a model that is already on sale. Check the [list of recorded price changes](/changes/), which marks real vendor changes apart from our own corrections.

## Ways to pay less without changing models

- **Batch.** Work that can wait up to 24 hours costs half as much, according to OpenAI's [batch guide](https://developers.openai.com/api/docs/guides/batch).
- **Background requests.** On several models, OpenAI lists these at 30% or 40% off, depending on how long you can wait.
- **A smaller model for the easy part.** Sorting and short replies often do not need the model that writes your hardest answers. See the [cheapest model for each job](/cheapest/).

## Stop the next surprise

OpenAI's [spend limits guide](https://developers.openai.com/api/docs/guides/spend-limits) describes two different things. An alert sends a message and lets traffic continue. A hard limit stops requests, and your app gets an error until you raise it or the period ends. Set an alert low and a hard limit at the most you could stand to lose.

To see what a change would do before you make it, put your own token counts into [the calculator](/).
