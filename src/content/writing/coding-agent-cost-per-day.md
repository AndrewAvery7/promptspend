---
slug: coding-agent-cost-per-day
title: What Does a Coding Agent Cost per Day?
description: The daily and monthly API cost of a coding agent on nine current models, the session we priced, and why your own day can cost many times more or less.
published: 2026-12-29
category: cost-guide
image: /writing/coding-agent-cost-per-day/cover.png
imageAlt: Cover titled What does a coding agent cost per day, with a diagram of a session whose input grows at every one of twelve steps
---

Ten medium-sized sessions a day cost about {{day claude-sonnet-5-6}} on an everyday model, Claude Sonnet 5.6, if you pay for the API and caching works. The same day costs about {{day claude-haiku-5-5}} on a small model, Claude Haiku 5.5, and about {{day gpt-6.3-astra}} on a flagship, GPT-6.3 Astra. Those figures use the prices of {{date}}.

[[coding-day: gpt-6-luna, claude-haiku-5-5, deepseek-deepseek-v4-flash, gemini-gemini-4-helium-eap, claude-sonnet-5-6, gpt-6.2-sol, xai-grok-4.7, claude-opus-5-6, gpt-6.3-astra]]

These are estimates for one stated session, not an average of real users. The next section says exactly what we counted, so you can see how far your own work is from it.

## The session we priced

- The agent takes 12 steps to finish.
- It carries 3,000 tokens of instructions.
- It reads about 1,500 new tokens at each step: a file, a test result or your reply.
- It writes about 2,500 tokens at each step: code, a plan or an explanation.

That is a small feature or a bug fix. A session that explores a big codebase reads much more.

## Why the reading adds up

At step 1 the agent reads its instructions and your request. At step 12 it reads all of that again, plus everything it read and wrote in the 11 steps between. In this session the agent writes 30,000 tokens and is billed for reading 318,000.

So the length of a session matters more than the number of sessions. If you double the steps, the reading almost quadruples. Two sessions of 12 steps cost less than one of 24.

## What caching does

Most of each step repeats the step before it. Vendors charge less for input they have just seen, so an agent that uses caching well costs far less than the plain list price suggests. One session on Claude Sonnet 5.6 costs {{session claude-sonnet-5-6}} with no caching and {{session-cached claude-sonnet-5-6}} when 60% of the input comes from the cache.

We use 60% because it is a careful guess, not because it is typical. An agent that keeps its history in the same order can do better. Changing the instructions or the list of tools in the middle of a session starts the cache over.

## What this leaves out

- **Failed attempts.** If the agent takes a wrong turn and you start again, you pay twice. A cheap model that needs three tries may cost more than a better one that needs one.
- **Hidden reasoning.** Many models think before they act, and that is billed as output.
- **Several agents at once.** Four agents working side by side cost about four times as much.
- **Tool fees.** Web search and hosted containers are charged separately by some vendors.
- **Your time.** For most people, this costs far more than any model on the list.

## Would a subscription cost less?

It depends on how much you use it. A plan has a fixed price and limits that most vendors do not publish exactly. We worked out [how many sessions a month it takes for each main plan to pay off](/subscription-or-api/). If you code with an agent every workday, a plan is worth checking first. If you use one a few times a month, the API is usually cheaper.

## How to measure your own day

1. Use an API key only for your coding agent, and set a spending limit on it.
2. Work normally for a week.
3. Open the vendor's usage page and divide the total by the days you worked.
4. Look at input tokens per request. If the number is very large, start new sessions more often.

To test another model on the same work, put your numbers into [the calculator](/), or see [every current model ranked for a coding agent](/cheapest/coding-agent/).
