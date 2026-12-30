---
slug: accuracy
title: Price Accuracy Scoreboard | PromptSpend
description: How many of PromptSpend's AI model prices were found on the vendor's own page, vendor by vendor, every mistake we corrected, and how to check any price.
heading: How accurate are our prices?
updated: 2026-12-29
---

Anyone can say their prices are right. This page lets you check. A program counts these numbers from our own records every time the site is built. Nobody types them in, so a bad day shows up as a bad day.

## The scoreboard

We track {{accuracy.models}} models. For {{accuracy.vendorRead}} of them, we took the price from the vendor's own page. For the other {{accuracy.fromFeed}}, it comes from a public price list, and the model's page says so. {{accuracy.rowsNote}}

Each day a check opens the vendors' pages and looks for our prices. This is the count from {{accuracy.checkedOn}}. "All others" covers cached input, cache writes, long prompts and promotions.

[[accuracy: today]]

### What "seen" proves

A price counts as seen in one of two ways:

- **A program found it.** The vendor's page shows our exact price, written as a price, close to the model's name. The evidence file keeps the line it stood in. This covers {{accuracy.quoted}}.
- **An AI reader found it.** The AI read the page and gave our price for that model. A program then checked that the page prints that number. The evidence file has no line for these, so they are weaker proof. This covers {{accuracy.aiRead}}.

Matching digits are not enough. The "one" in "per one million tokens" is not a price. An earlier version of this check made that mistake on a few prices. We fixed it, and the count fell.

### What "not seen" means

A price that is not seen is not always wrong. It means this check did not find it.

- {{accuracy.listed}} of these prices come from a public list. We seldom have a vendor's page to check them against, so they stay not seen.
- For the rest, the model's page gives a date. That is the last day an AI reader, or one of us, compared the model's main prices with the vendor's page. It is not proof of every price, so it does not count here.

## Vendor by vendor

"Oldest reading" is the longest any seen price has gone since we last found it on the vendor's page.

[[accuracy: vendors]]

## When we were wrong

Since {{accuracy.since}}, our record shows {{accuracy.repriced}} changed by vendors. Another {{accuracy.corrected}} moved only in our record: a mistake of ours, or its fix. These are the latest of our own:

[[accuracy: corrections]]

The [price changes page](/changes/) lists every change and marks our own corrections. The [corrections log](/corrections/) explains the bigger mistakes and what we did about them.

## Check any price yourself

1. Open the model's page from the [full list](/models/). It names the source and the day we last checked it.
2. Follow the link to the vendor's page and compare the numbers.
3. To see what our program saw, open the [evidence file](/data/price-evidence.json). For each price it gives the page, the day and, in most cases, the line of text the price was in.
4. To see what we published on an earlier day, use the [price history](/data/).

If a number is wrong, email [info@promptspend.com](mailto:info@promptspend.com) with the model and the vendor's page. If you are right, we aim to fix it quickly, and it will be listed here.

## What this page does not prove

- We count our own work. No outside firm has checked it.
- Finding the right number on the right page does not prove it was read for the right model. We compare each reading with a second source, but a person can still catch what a program misses.
- We do not know how many hours passed between a vendor's change and ours, because most vendors do not say when they changed a price.
- These are list prices. Your contract, region or taxes can change what you pay.

To check the arithmetic and not only the prices, use our free [cost math tests](/cost-math/). The [about page](/about/) says how the daily check works.
