---
slug: 2026-11-price-movement-report
title: November 2026 LLM Price Changes: Mistral Large 4 Cut in Half
description: Every LLM price change PromptSpend recorded in November 2026: Mistral Large 4 halved, Gemini 4 Carbon's launch rate ended, and eight models joined.
published: 2026-12-12
category: report
updated: 2026-12-17
---

Which LLM prices changed in November 2026? Only two models moved. Mistral
Large 4 was cut roughly in half, to $0.70 input and $2.10 output per million
tokens, and Gemini 4 Carbon's introductory rate of $2 / $10 ended, leaving
its $4 / $20 list price in force from December 1. Everything else in the
catalog held its price, while eight new models arrived, including Claude
Fable 5.2 and GPT-6.2.

This is the November entry in PromptSpend's monthly series, after the
[August](https://promptspend.com/writing/2026-08-price-movement-report/),
[September](https://promptspend.com/writing/2026-09-price-movement-report/)
and [October](https://promptspend.com/writing/2026-10-price-movement-report/)
reports. It is sourced entirely from
[`docs/pricing-changelog.md`](https://github.com/AndrewAvery7/promptspend/blob/main/docs/pricing-changelog.md),
the append-only log our daily sync writes every time it touches a price, a
model or a provenance field, and from the live catalog at
[promptspend.dev/v1/models](https://promptspend.dev/v1/models). Every price
below carries the date it was last confirmed. The data is released under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): reuse it freely,
and credit PromptSpend.

## November at a glance

| Model           | Change            | Before (in / out per 1M) | Now (in / out per 1M) | Last confirmed |
| --------------- | ----------------- | ------------------------ | --------------------- | -------------- |
| Mistral Large 4 | Price cut         | $1.36 / $4.18            | $0.70 / $2.10         | 2026-12-12     |
| Gemini 4 Carbon | Launch rate ended | $2 / $10 (until Nov 30)  | $4 / $20              | 2026-12-12     |
| GPT-5.6 Sol     | Promotion ended   | $4 / $20 (until Nov 30)  | $5 / $30              | 2026-12-12     |

The log recorded nine price rows in November, across three model ids, all on
November 11. Six belong to Mistral Large 4, which is listed under two ids, and
three to Gemini 4 Carbon. GPT-5.6 Sol's promotion was tracked as a dated
introductory rate, so the log doesn't count its end as a price change. You
still pay more now, which is why it's in the table.

## The largest move: Mistral Large 4 went GA at half price

On 2026-11-11, Mistral Large 4 fell by half on all three rates:

- Input: $1.36 → $0.70 per million tokens (−49%)
- Output: $4.18 → $2.10 per million tokens (−50%)
- Cached input: $0.14 → $0.07 per million tokens (−50%)

The pinned id `mistral-large-4-0` moved the same way on the same day, which is
why the log shows six rows for one model.

Our daily vendor check first saw the lower price on Mistral's model page on
October 31, while we still recorded $1.36 / $4.18. We read the page ourselves
on November 11: it marked Mistral Large 4 as generally available from
November 5, 2026, and printed $0.70 input, $0.07 cached input and $2.10 output
per million tokens, with no strikethrough, launch or promotional wording.
Mistral's changelog gave no reason for the cut, so our record follows the
page. We read the page again today and it still shows $0.70 / $0.07 / $2.10.
Last confirmed 2026-12-12.

In about two months the model went from a $0.68 / $2.09 launch discount, to a
$1.36 / $4.18 list price, to a $0.70 / $2.10 GA price. If the new price turns
out to be an unannounced promotion, the daily page check will flag it the
morning the page changes.

For a bill, take a workload of 10 million input tokens and
2 million output tokens a month. At the old price that cost $21.96
(10 × $1.36 + 2 × $4.18). At the new price it costs $11.20
(10 × $0.70 + 2 × $2.10), a saving of $10.76, or 49%.

## Gemini 4 Carbon: a launch rate that ended on schedule

On 2026-11-11, the day after Gemini 4 Carbon joined the catalog, the log
shows its price doubling:

- Input: $2 → $4 per million tokens (+100%)
- Output: $10 → $20 per million tokens (+100%)
- Cached input: $0.10 → $0.20 per million tokens (+100%)

Google didn't raise the price. Our feed picked the model up on
November 10 at $2 / $10, which was an introductory rate. Google's pricing page
read "$2.00 through November 30, 2026. $4.00 starting December 1, 2026," with
the same pattern for output ($10, then $20) and caching ($0.10, then $0.20).
On November 11 we recorded $4 / $20 as the list price and kept the $2 / $10
rate as an introductory price ending November 30, so estimates for December
onward would not come out at half the real cost.

The same 10-million-in, 2-million-out workload cost $40 a month at the launch
rate and costs $80 at list price. If you sized a budget on Carbon in
November, the real cost is now double. Last confirmed 2026-12-12 against
[Google's pricing page](https://ai.google.dev/gemini-api/docs/pricing).

Gemini 4 Argon, added in October, had the same introductory rate end on the
same day. Its price was already recorded that way, so it isn't in November's
price count. It now costs $4 / $20, last confirmed 2026-12-12.

## GPT-5.6 Sol's promotion

OpenAI ran GPT-5.6 Sol at $4 / $20 against a $5 / $30 list price. The end date
moved from November 21 to November 30 during the month (the log shows the
promotion disappearing on November 22 and returning on November 24). It has
now ended, and $5 / $30 with $0.50 cached input is in force, last confirmed
2026-12-12 against [OpenAI's pricing page](https://developers.openai.com/api/docs/pricing).

## Eight new models

Prices per million tokens, input / output, as recorded now:

| Model             | Added      | Price                                                | Last confirmed | Source                         |
| ----------------- | ---------- | ---------------------------------------------------- | -------------- | ------------------------------ |
| Claude Fable 5.2  | 2026-11-09 | $8 / $40                                             | 2026-12-12     | Community price list (LiteLLM) |
| Gemini 4 Carbon   | 2026-11-10 | $4 / $20                                             | 2026-12-12     | Google                         |
| Gemini 4 Hydrogen | 2026-11-12 | $1.50 / $7.50                                        | 2026-12-12     | Google                         |
| GPT-6.2 Astra     | 2026-11-17 | $8 / $40                                             | 2026-12-12     | OpenAI                         |
| GPT-6.2 Sol       | 2026-11-17 | $2 / $10                                             | 2026-12-12     | OpenAI                         |
| Gemini 4 Neon     | 2026-11-19 | $3 / $15                                             | 2026-12-12     | Google                         |
| MAI-Code-2        | 2026-11-30 | $1 / $5 (intro $0.50 / $2.50 until 2027-05-16)       | 2026-12-12     | GitHub Copilot billing docs    |
| MAI-Code-2-Flash  | 2026-11-30 | $0.10 / $0.50 (intro $0.05 / $0.25 until 2027-05-16) | 2026-12-12     | GitHub Copilot billing docs    |

Seven of the eight are confirmed against the vendor's own page. Claude
Fable 5.2's price comes from LiteLLM's community-kept price list and is marked
that way on its PromptSpend page.

On November 18 we started tracking
GPT-6.2's cache-write price, its batch discount (half price) and its
long-context rates. Past 272,000 tokens of input, GPT-6.2 Astra costs
$16 / $60 and GPT-6.2 Sol costs $4 / $15 per million tokens, last confirmed
2026-12-12. Kimi K3 and Kimi K3.1 Pro gained a tracked batch discount on
November 24.

The six November flagships got capability scores on our
editorial 0 to 100 scale on November 25: Claude Fable 5.2 98, Gemini 4 Neon 96,
GPT-6.2 Astra 96, Gemini 4 Carbon 95, GPT-6.2 Sol 94, Gemini 4 Hydrogen 93.
These are PromptSpend's own scale, mapped from the Artificial Analysis index,
not vendor figures.

## The rest of the month, by kind

Every changelog entry in November, tallied by the label the sync gave it:

1. Review: 80. A disagreement between sources noted, updated or cleared; no price changed.
2. Coverage: 25. A field the catalog wasn't tracking before now is, or one a vendor stopped publishing.
3. Metadata: 20. Six capability scores, six status changes, three display names, two output limits and three detail fixes on MAI-Code-2.
4. Price: 9. Across three model ids, described above.
5. Added: 8. Described above.
6. Provider: 0.
7. Corrected: 0.

That's 142 entries in total. Six models were archived as retired: Gemini 3.5
Flash, Gemini 3.7 Flash, MiniMax M2, M2.1 and M2.5, and Claude Sonnet 4.5.
Archived models keep their last price on their page, frozen, but drop out of
the pickers.

## What's still disputed

When a source disagrees with our record, the model carries an open
`needsReview` flag until the disagreement is resolved. On December 1 three
models carried one: Gemini 4 Carbon, Gemini 4 Argon and GPT-5.6 Sol. All three
came from promotions that ended on November 30, which our morning check read
as still running. We fixed the check so it ignores a promotion whose last day
has passed, and the flags cleared.

As of the catalog generated 2026-12-12, the count is 0. You can check it
yourself:

```bash
curl -s https://promptspend.dev/v1/health
```

A flag means two sources disagree right now. Either of them could turn out to be the correct one.

## FAQ

**Did any LLM get more expensive in November 2026?**
No list price went up. Gemini 4 Carbon and GPT-5.6 Sol now cost more than
they did in November, but only because their introductory or promotional
rates ended on November 30. Their list prices didn't change.

**Is Mistral Large 4's new price permanent?**
Mistral hasn't said. Its page shows $0.70 / $2.10 with no promotional wording,
last confirmed 2026-12-12. If that changes, PromptSpend's daily check will
flag it.

**Why does PromptSpend count Mistral Large 4 twice?**
Mistral publishes two API ids for the same model, `mistral-large-4` and
`mistral-large-4-0`. People call it by either one, so both are listed at the
same price.

**How do I get told when a price changes?**
PromptSpend publishes a [price-change feed](https://promptspend.com/changes/)
and offers free alerts. Our earlier article,
[Get Warned When an LLM Changes Price or Is Retired](https://promptspend.com/writing/get-warned-when-a-model-changes-price-or-is-retired/),
covers the options.

**Where do these prices come from?**
Each model's record names its source and the date it was last confirmed, in
the `provenance` field of the [catalog API](https://promptspend.dev/v1/models).
Most come straight from the vendor's own pricing page.

The next report covers December. To see what any of these models would cost
for your own workload today, use [PromptSpend](https://promptspend.com).
