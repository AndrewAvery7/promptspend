---
slug: about
title: How PromptSpend checks prices | PromptSpend
description: Where every price comes from, how it is re-checked each morning, and what happens when two sources disagree.
heading: How PromptSpend checks prices
updated: 2026-12-30
---

PromptSpend is a free calculator and reference for what large language model (LLM) APIs cost. It is open source under the MIT license, and the whole pipeline that gathers the prices is public on [GitHub](https://github.com/AndrewAvery7/promptspend).

## Where the prices come from

Every price names its source and its date. Prices read from a vendor also link to the page. The sources are ranked, and a lower source can never overrule a higher one:

1. **The vendor's own price**, read from its pricing page. This wins over everything else.
2. **The LiteLLM community price list**, used for models a vendor does not list on a page we can read. Those rows stay labeled as feed-sourced.
3. **OpenRouter**, used only as a cross-check. It can raise a flag but never changes a number, because a reseller's price can legitimately differ from the vendor's list price.

## How it is checked

A scheduled job re-reads the sources every morning. If a source is missing, or the list would suddenly shrink, the job stops and publishes nothing, so a partial list never goes out. A separate daily check opens each vendor's pricing page. A program looks for our prices there, and an AI reader reads them. When two sources disagree, the site marks the price as disputed. The [accuracy scoreboard](/accuracy/) shows how many prices were found, vendor by vendor. You can also check the arithmetic with our free [cost math tests](/cost-math/).

## What the comparisons assume

Monthly bills on the model and comparison pages use the same three ordinary workloads everywhere: a support chatbot, a document summarizer and a coding agent, each with its token counts written out so the arithmetic can be checked. No caching and no batch discount are assumed unless a page says so. Benchmark figures, where shown, name the independent leaderboard they came from and the date they were read.

## Independence

No vendor pays to be listed, to rank higher or to be left out. The same published rules decide the order of a table for every vendor. Links to vendors are ordinary links: none carries a referral or affiliate code, so PromptSpend earns nothing when you follow one.

We use AI tools, including Claude by Anthropic, to help build and check this site. Anthropic's prices are read and checked the same way as everyone else's.

There are no sponsors today, and the site and apps show no ads. If that changes, a sponsor will be labeled as one in words, will sit outside the prices, and will never change an order, a price or a "cheapest" label. A company whose prices are listed here may not sponsor at first. The full rules are [public](https://github.com/AndrewAvery7/promptspend/blob/main/docs/SPONSORS.md).

One thing may surprise you on a site that shows no ads: the website loads advertising tags from Meta and LinkedIn, and session recording from Microsoft. They help us advertise PromptSpend and see how it is used. They have no effect on any price. The [privacy policy](/privacy/) lists what each one receives.

## Who runs PromptSpend

PromptSpend is a product of Crestwood Holdings Management LLC. It is free to use, and today it brings in no money. See the [terms](/terms/), the [privacy policy](/privacy/) and how [accessible](/accessibility/) it is.

## Corrections

The bigger mistakes are logged in public on the [corrections page](/corrections/), with what went wrong. When we find that a price change was our own mistake, or its fix, we label it as ours on the [price changes page](/changes/) and in the [feed](/feed.xml), apart from real vendor price changes.

## Contact

Email [info@promptspend.com](mailto:info@promptspend.com). To report a wrong price, include the model and the vendor page that shows the right one.
