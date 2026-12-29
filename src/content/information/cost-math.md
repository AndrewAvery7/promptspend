---
slug: cost-math
title: Is Your AI Cost Math Right? Free Test Set | PromptSpend
description: Free, open worked examples for testing AI cost code: cached tokens, cache writes, long prompts, batch and reasoning, each with the exact answer and its source.
heading: Is your cost math right?
updated: 2026-12-29
---

If your code turns token counts into dollars, this file can tell you whether it does it correctly. It holds {{costmath.cases}} worked examples for {{costmath.vendors}} vendors. Each one gives the token counts in the vendor's own field names, the exact cost, the vendor's rule, and a link to the page the rule came from.

**[Download the tests (JSON)](/data/cost-math-tests.json).** They are free to use under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), including at work.

## What the tests cover

[[costmath: groups]]

{{costmath.withWrong}} of the examples also list wrong answers and the mistake behind each one. If your code gives one of those numbers, you know what to fix.

## Where cost code usually goes wrong

[[costmath: traps]]

## How to use the file

1. Read `priceCards`. Each card has one model's prices per million tokens, as the vendor printed them on the `readOn` date. Give your code these prices, not today's.
2. For each entry in `cases`, pass every item in `requests` to your code, along with `tier` (`standard`, `batch` or `peak`) and `region` if there is one.
3. Add up the cost of the requests and compare the total with `expected.usd`. It is text, not a number, so that no digit is lost.
4. If the two differ, `expected.lines` shows the cost of each kind of token.

A difference smaller than a billionth of a dollar is only rounding inside your programming language.

The prices are frozen, so the answers never change. That also means this file is not a price list. For current prices, use the [open data](/data/) or the [API](/api/).

## How we checked the answers

Two separate programs work out every answer: the one that wrote the file, and one in our tests. A third, the engine behind the [calculator](/), checks every case it covers. They must agree before the site can be published. The file includes {{costmath.vendorWorked}} examples from a vendor's own page, and our answers match the amounts printed there.

We read each vendor's page on the date shown. If you find a mistake, or want a case added, email [info@promptspend.com](mailto:info@promptspend.com) or [open an issue](https://github.com/AndrewAvery7/promptspend/issues).

See also [how accurate our prices are](/accuracy/).
