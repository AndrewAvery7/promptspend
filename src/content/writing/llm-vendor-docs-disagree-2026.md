---
slug: llm-vendor-docs-disagree-2026
title: When LLM Vendors' Own Docs Disagree: 3 Cases From 2026
description: Three times in 2026, an LLM vendor's own pages contradicted each other about a model. The exact quotes from Cohere, OpenAI and Mistral, and what happened next.
published: 2026-12-30
category: report
image: /writing/llm-vendor-docs-disagree-2026/cover.png
imageAlt: Cover titled When LLM vendors' own docs disagree, with three cases: Cohere, one model ID with two specifications, fixed the next day; OpenAI, four models shut down but still on the pricing page, removed by November 12; Mistral, a model page marked GA while the model list says retired, no reply yet
---

PromptSpend checks most of the prices it lists against the vendors' own pages every morning. Sometimes a vendor's pages disagree with each other, and every price tracker that reads them can inherit the error. When we find a case like that, we tell the vendor.

This piece covers the cases from 2026 that met our bar: we can quote two of the vendor's own pages, word for word, saying different things about the same model. That bar dropped more leads than it kept. Of the seven vendors where we had a lead, three cases survived. Two meet the bar outright. The third, Mistral, needs one extra step, matching a model's name to its versions, and we say so there.

| Vendor  | What disagreed                                             | Reported    | Outcome                    |
| ------- | ---------------------------------------------------------- | ----------- | -------------------------- |
| Cohere  | One model ID, two specifications                           | August 18   | Fixed August 19            |
| OpenAI  | Shut down, but still on the pricing page                   | October 29  | Removed by November 12     |
| Mistral | "GA" with a price on one page, retired versions on another | December 18 | No reply as of December 30 |

## 1. Cohere: one model ID, two specifications

On August 18, Cohere's Command A page gave the model ID `command-a-plus-05-2026` with "Context Window: 256,000 tokens", "Max Output Tokens: 8,000 tokens" and "Hardware: Requires two GPUs to run (A100s / H100s)". Cohere's [models page](https://docs.cohere.com/docs/models) gave the same ID a 128k context window, a 64k maximum output and "1 x B200 or 2 x H100 GPUs".

We opened [an issue on Cohere's public docs repository](https://github.com/cohere-ai/cohere-developer-experience/issues/794) that day, with both quotes. Cohere's docs team replied the next day: Command A and Command A+ are separate models, and the Command A page had been given the newer model's ID by mistake. [The fix](https://github.com/cohere-ai/cohere-developer-experience/pull/795), which shows the wrong ID being replaced, was merged on August 19.

We read the pages again on December 30. The [Command A page](https://docs.cohere.com/docs/command-a) gives `command-a-03-2025`, 256,000 tokens and 8,000 tokens ([archived copy from August 21](https://web.archive.org/web/20260821105033/https://docs.cohere.com/docs/command-a), after the fix). The [Command A+ page](https://docs.cohere.com/docs/command-a-plus) and the models page agree on 128k and 64k. This is the outcome we hope for: a public channel, a fast reply, and a fix anyone can check.

## 2. OpenAI: shut down, but still on the pricing page

On October 29, OpenAI's deprecations page said: "Access to these models was shut down on October 23, 2026." Its table listed o1, o1-pro, o3-mini and o4-mini with that date ([archived copy](https://web.archive.org/web/20261029195756/https://developers.openai.com/api/docs/deprecations)).

The same day, OpenAI's pricing page still carried rates for all four ([archived copy](https://web.archive.org/web/20261029194256/https://developers.openai.com/api/docs/pricing)):

| Model   | Input per 1M | Output per 1M | Where on the pricing page         |
| ------- | -----------: | ------------: | --------------------------------- |
| o1      |       $15.00 |        $60.00 | Standard table, "All models" view |
| o1-pro  |      $150.00 |       $600.00 | Standard table, "All models" view |
| o3-mini |        $1.10 |         $4.40 | Standard table, "All models" view |
| o4-mini |        $1.10 |         $4.40 | Standard table, "All models" view |

The Standard table shows only a few of the newest models until you press "All models". That button doesn't work in the archived copy, so the four rows are in that page's source rather than on screen. One entry was in plain view: the fine-tuning table listed `o4-mini-2025-04-16` at "$100.00 / hour" for training, $4.00 input and $16.00 output per million tokens. The page also said the fine-tuning platform was closed to new users.

We posted in [OpenAI's developer forum](https://community.openai.com/t/1410799) that day, naming all four. Within eight minutes a community member replied that they could see only o4-mini, and flagged it to OpenAI's support account. The archived pricing page from [November 12](https://web.archive.org/web/20261112113702/https://developers.openai.com/api/docs/pricing) has none of the four. On November 14, OpenAI's support account confirmed that they "no longer appear in the Standard or Batch pricing tables".

Why it mattered: anyone pricing a workload from the full table could have budgeted for a model that had already been shut down. We were caught by it too, as the section on our side explains.

## 3. Mistral: "GA" on the model page, retired in the model list

Mistral's [page for Mistral 7B](https://docs.mistral.ai/models/mistral-7b) labels the model "GA", for general availability, with a price of $0.25 input and $0.25 output per million tokens. Its [pricing page](https://docs.mistral.ai/inference/pricing) lists the same price. But the "Deprecated & retired models" table on Mistral's own [models page](https://docs.mistral.ai/models) lists versions 0.1, 0.2 and 0.3 of Mistral 7B, all with a retirement date of March 30, 2025. The [page for version 0.3](https://docs.mistral.ai/models/mistral-7b-0-3) says "This model is retired since March 30, 2025."

Two more models follow the pattern:

| Model            | Its own page | Price on that page (in / out per 1M) | Latest retirement date in the models table |
| ---------------- | ------------ | ------------------------------------ | ------------------------------------------ |
| Mistral 7B       | GA           | $0.25 / $0.25                        | March 30, 2025 (version 0.3)               |
| Magistral Medium | GA           | $2 / $5                              | July 31, 2026 (version 1.2)                |
| Magistral Small  | GA           | $0.50 / $1.50                        | July 31, 2026 (version 1.2)                |

We read these pages on December 15 and again on December 30. The labels, prices and dates above were the same both times.

It matters because of what happens to a request. Mistral's [lifecycle page](https://docs.mistral.ai/inference/model-lifecycle) says requests to a retired model either fail with an error or "go to its replacement model", and that "you're billed at the replacement's price". So the price printed on the old model's page may not be the one you pay. Mistral's table names a replacement for each retired version, and the lifecycle page tells customers to migrate before the retirement date.

One caveat, which makes this the weakest of the three cases: the three pages marked GA name no version, so we are matching each one to its retired versions by name. We reported it to Mistral support by email on December 18. We had no reply as of December 30, and will update this page if one arrives.

## What we did on our side

- **Cohere:** PromptSpend lists Command A (`command-a-03-2025`) at 256,000 and 8,000 tokens, which the fix confirmed. Command A+ is not in our catalog.
- **OpenAI:** we had the same problem. Until October 29 we also listed these models as current, six days after the shutdown, because our daily check read the pricing page. That day we archived them, so each keeps its last price, frozen, on its own page, and we added a daily check of vendors' deprecation pages.
- **Mistral:** Mistral 7B, Magistral Medium and Magistral Small have never been in our catalog, so no price of ours was affected.

Our own mistakes are listed on [the corrections page](https://promptspend.com/corrections/), and every price change is on [the changes page](https://promptspend.com/changes/).

## Leads that did not meet the bar

We reported the first two of these as well, and on a closer look they did not hold up as contradictions.

- **Moonshot (Kimi K2.5):** in August, the model was missing from the pricing index while the models page listed it. A dedicated price page still existed, just unlinked, so the pages did not contradict each other. Moonshot has since retired the model.
- **Amazon Nova:** a footnote says cached reads cost 75% less than input, while one table prints N/A in the cache-read column. N/A can mean the option isn't offered there.
- **MiniMax:** the case needed three steps of inference.
- **xAI (Grok Build 0.1):** by the time we checked, the pricing page no longer listed it.

## How to report a docs error to a vendor

These are the channels we used:

- **Cohere:** an issue on its [public docs repository](https://github.com/cohere-ai/cohere-developer-experience/issues) on GitHub.
- **OpenAI:** the Documentation category of its [developer forum](https://community.openai.com/c/documentation/14). Our new account could not post links, so we wrote page addresses as plain text.
- **Mistral:** email to [support@mistral.ai](mailto:support@mistral.ai).
- **Moonshot:** email to [api-service@moonshot.ai](mailto:api-service@moonshot.ai).
- **AWS:** the feedback box at the bottom of its pages. It is anonymous, so don't expect a reply.

Quote both pages, give both addresses and the date you read them, and save an archive copy first. Pages change, and a quote you can't show is hard to act on.

## The rule, again

Two quotes, same vendor, same model, and as little inference as possible. If you find one, tell the vendor first, then tell us at [info@promptspend.com](mailto:info@promptspend.com). If you want to hear when a price moves or a model is retired, [here are four free ways](https://promptspend.com/writing/get-warned-when-a-model-changes-price-or-is-retired/).
