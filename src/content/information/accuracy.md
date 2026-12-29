---
slug: accuracy
title: Price Accuracy Scoreboard | PromptSpend
description: How many of PromptSpend's AI model prices were found on the vendor's own page, vendor by vendor, every mistake we corrected, and how to check any price.
heading: How accurate are our prices?
updated: 2026-12-29
---

Anyone can say their prices are right. This page lets you check. A program counts these numbers from our own records every time the site is built. Nobody types them in, so a bad day shows up as a bad day.

## The scoreboard

We track {{accuracy.models}} models. For {{accuracy.vendorRead}} of them, we took the price from the vendor's own page. For the other {{accuracy.fromFeed}}, it comes from a public price list, and the model's page says so.

Each day a check opens the vendors' pages and looks for every price we have on file. A price counts as seen only if the page shows that same number. This is the count from {{accuracy.checkedOn}}. "All others" covers cached input, cache writes, long prompts and promotions.

[[accuracy: today]]

A price that is not seen is not always wrong. It means our daily check did not find the number. Some pages are hard for a program to read. We read those prices ourselves, and the model's page gives the date. Prices from a public list are never counted as seen.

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

If a number is wrong, email [info@promptspend.com](mailto:info@promptspend.com) with the model and the vendor's page. If you are right, we fix it and list it here.

## What this page does not prove

- We count our own work. No outside firm has checked it.
- Finding the right number on the right page does not prove it was read for the right model. We compare each reading with a second source, but a person can still catch what a program misses.
- We do not know how many hours passed between a vendor's change and ours, because most vendors do not say when they changed a price.
- These are list prices. Your contract, region or taxes can change what you pay.

To check the arithmetic and not only the prices, use our free [cost math tests](/cost-math/). The [about page](/about/) says how the daily check works.
