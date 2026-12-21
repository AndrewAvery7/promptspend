---
slug: 2026-10-price-movement-report
title: October 2026 LLM Price Changes: Mistral Discount Ends
description: Every LLM price change PromptSpend recorded in October 2026: the Mistral Large 4 launch discount ended, Sonnet 5.5 cache reads halved, 45 models joined.
published: 2026-12-17
category: report
image: /writing/2026-10-price-movement-report/cover.png
imageAlt: Before-and-after chart of the three price changes PromptSpend recorded in October 2026 per million tokens: Mistral Large 4 input rose from $0.68 to $1.36 as its launch discount ended, Amazon Nova 2 Pro's recorded output price fell from $17.50 to $10.00 when our feed moved from Priority to Standard tier, and Claude Sonnet 5.5 cache reads fell from $0.20 to $0.10
---

_A late entry: this report covers October 2026 but was published on
December 17, 2026, after the
[November report](https://promptspend.com/writing/2026-11-price-movement-report/).
The tally was re-run on December 17 over the complete month, and every
current price quoted below was checked in the live catalog that day._

Which LLM prices changed in October 2026? Two, for real. Mistral Large 4
roughly doubled, to $1.36 input and $4.18 output per million tokens, when its
two-week launch discount ran out, and Claude Sonnet 5.5's cache-read price
was halved. A third change, Amazon's Nova 2 Pro falling 43%, was most likely
our price feed switching from Amazon's Priority tier to its Standard tier,
not Amazon cutting its price. No vendor raised a list price. The other big
October number is coverage: 45 models joined the catalog, most of them models
that were already on sale and that we hadn't tracked yet.

This is the October entry in PromptSpend's monthly series, between the
[August](https://promptspend.com/writing/2026-08-price-movement-report/),
[September](https://promptspend.com/writing/2026-09-price-movement-report/)
and [November](https://promptspend.com/writing/2026-11-price-movement-report/)
reports. It is sourced entirely from
[`docs/pricing-changelog.md`](https://github.com/AndrewAvery7/promptspend/blob/main/docs/pricing-changelog.md),
the append-only log our daily sync writes every time it touches a price, a
model or a provenance field, and from the live catalog at
[promptspend.dev/v1/models](https://promptspend.dev/v1/models). The data is
released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):
reuse it freely, and credit PromptSpend.

## October at a glance

| Model             | Change                | Before (per 1M)  | After (per 1M) | Changed    |
| ----------------- | --------------------- | ---------------- | -------------- | ---------- |
| Mistral Large 4   | Launch discount ended | $0.68 / $2.09    | $1.36 / $4.18  | 2026-10-21 |
| Amazon Nova 2 Pro | Feed tier corrected   | $2.1875 / $17.50 | $1.25 / $10.00 | 2026-10-03 |
| Claude Sonnet 5.5 | Cache reads halved    | $0.20 cached     | $0.10 cached   | 2026-10-21 |

Prices are input / output per million tokens unless marked cached. The log
recorded ten price rows in October across four model ids: six for Mistral
Large 4 (it is listed under two ids), three for Nova 2 Pro and one for
Sonnet 5.5.

## The largest move: Mistral Large 4's launch discount ran out

On 2026-10-21, Mistral Large 4 roughly doubled on all three rates:

- Input: $0.68 → $1.36 per million tokens (+100%)
- Output: $2.09 → $4.18 per million tokens (+100%)
- Cached input: $0.068 → $0.14 per million tokens (+106%)

The pinned id `mistral-large-4-0` moved the same way on the same day.

Mistral didn't raise a price. Its changelog says the model went into Public
Preview on 2026-10-06 with launch pricing of 50% off for two weeks. Our
catalog picked the model up the next day, at the discounted rate, from the
price feed we read. When we read Mistral's model page and API pricing page
on 2026-10-21, both printed $1.36 input, $0.14 cached input and $4.18 output,
with no promotional wording: the two weeks had run out.

We should have shown $0.68 / $2.09 as a launch discount with an end date from
the day we added the model, the way we show introductory prices elsewhere.
We didn't, so for two weeks the catalog showed a discount as if it were the
regular price. Dated introductory rates are now how we record a launch price.

For a bill, take 10 million input tokens and 2 million output tokens a month.
At the launch rate that cost $10.98 (10 × $0.68 + 2 × $2.09). At the list
price it cost $21.96 (10 × $1.36 + 2 × $4.18).

**What happened next.** On October 30, our daily check of Mistral's model
page read $0.70 / $2.10 against the $1.36 / $4.18 we recorded, and the row
was flagged on October 31. That was the start of November's story: Mistral Large 4 went
generally available at roughly half the October list price, and we recorded
$0.70 / $2.10 on November 11. The
[November report](https://promptspend.com/writing/2026-11-price-movement-report/)
has the details. As of December 17 the catalog still shows $0.70 / $2.10.

## Nova 2 Pro: a tier mix-up, not a price cut

On 2026-10-03, the catalog's price for Amazon's Nova 2 Pro (still a preview
model) fell by the same share on all three rates:

- Input: $2.1875 → $1.25 per million tokens (−43%)
- Output: $17.50 → $10.00 per million tokens (−43%)
- Cached input: $0.546875 → $0.3125 per million tokens (−43%)

This was most likely not an Amazon price cut. Both prices came from the
community-kept price list we read daily, and
[Amazon's own Nova pricing page](https://aws.amazon.com/nova/pricing/)
explains the pair: it lists Nova 2 Pro at $2.1875 input and $17.50 output on its
Priority tier, and at $1.25 / $10.00 on its Standard tier. So until October 3
we were most likely showing the premium Priority rate as the model's price, and the move
on that day was a correction to Standard. Our changelog labels it a price
change because that is what the record saw; nobody's bill changed. Amazon's
page still shows $1.25 / $10.00 for Standard, last confirmed December 17, 2026.

## Claude Sonnet 5.5: cache reads halved

On 2026-10-21, the catalog's cache-read price for Claude Sonnet 5.5 fell:

- Cached input: $0.20 → $0.10 per million tokens (−50%)

Anthropic's pricing page prices Sonnet 5.5 cache hits at $0.10 per million
tokens. Every other Sonnet 5.5 rate is unchanged: $2 input, $10 output, $2.50
and $4 for 5-minute and 1-hour cache writes, and half price in batch.

We recorded $0.20 when the model was added on 2026-09-29. Our daily check of
Anthropic's page flagged the difference on 2026-10-08, and we changed the
record on 2026-10-21. Our own records can't tell us whether Anthropic changed
the page in between or we misread it the first time. Either way, $0.10 is
what Anthropic prints: last confirmed December 17, 2026.

## The rest of the month, by kind

Every changelog entry in October, tallied by the label the sync gave it
(September in brackets):

- Review: 140 (299). A disagreement between sources noted, updated or
  cleared; no price changed.
- Metadata: 91 (30). 57 capability scores, 17 display names, 12 status
  changes (described below), three context windows and two output limits.
- Added: 45 (6). Described below.
- Coverage: 31 (16). A field the catalog wasn't tracking before now is, or
  one a vendor stopped publishing.
- Price: 10 (7). Across four model ids, described above. Three of the ten
  rows are the Nova 2 Pro tier correction.
- Provider: 4 (0). Four labs listed for the first time on 2026-10-24: Meta,
  Xiaomi, Inception and Microsoft.
- Corrected: 0 (0).

In total, 321 entries, against 358 in September.

**Added.** Most of October's 45 additions were not new launches. On
2026-10-24 and 2026-10-29 we widened the catalog to cover models that had
been on sale for a while, such as GPT-4o, GPT-4.1, the GLM-4.5 family,
Amazon's first-generation Nova models, Command R and OpenAI's "pro" models.
Among the new ones (input / output per million tokens, as recorded the day
each was added):

- Claude Haiku 5.5, added 2026-10-08 at $0.10 / $0.50
- Qwen 3.8 Max, added 2026-10-24 at $2 / $6
- Gemini 4 Argon, added 2026-10-24 at $4 / $20
- The GPT-6 family, added 2026-10-24: Astra at $10 / $50, Sol and 6.1 Sol at
  $2 / $10, Luna at $0.10 / $0.50, then GPT-6.1 Terra on 2026-10-27 at $1 / $5

**Context windows.** Mistral Large 4's context window went from 524,288 to
1,048,576 tokens on 2026-10-09 (both ids). Claude Sonnet 4.5's went back from
1M to 200K on 2026-10-10, reversing the September change we reported.

## Month over month

September against October:

- Models added: 6 → **45**, most of them existing models we started tracking
- Models moved to legacy: **4** in October (Command R+ 08-2024, GPT-5 Pro,
  Kimi K2.7 Code, o3-pro)
- Models archived as retired: 9 → **8** (Qwen3 Next 80B Instruct and
  Thinking, Qwen3 VL 235B, o1, o1-pro, o3-mini, o4-mini, Gemini 3.1
  Flash-Lite Preview)
- Model ids re-priced: 2 → **4**, none of them a vendor raising its list
  price, and one of them (Nova 2 Pro) a correction rather than a real move
- Changelog entries: 358 → **321**

Several of the legacy and archived models were added and marked on the same
day, 2026-10-29: we keep pages for models people may still be costing, even
after the vendor stops selling them.

## What was disputed at the end of October

When the September report went out, **1 model** carried an open
`needsReview` flag (Kimi K3). On November 1, the catalog carried **2**:

- **Mistral Large 4**, flagged October 31 when the vendor page showed the
  lower price described above. Settled on November 11 by reading the page.
- **MiniMax M2.5**, flagged October 31 because OpenRouter listed $0.27 /
  $0.95 against our $0.30 / $1.20, last confirmed on MiniMax's page on
  2026-10-19. MiniMax's pricing page had stopped listing the model, and on
  November 24 we archived it as retired.

Kimi K3's flag had cleared during October. A flag means two sources disagree
right now, not that either is necessarily wrong. Today's count is always at:

```bash
curl -s https://promptspend.dev/v1/health
```

## Reading this report

This report is out of order. The series now covers August, September,
October and November 2026, with December's report due in January.
