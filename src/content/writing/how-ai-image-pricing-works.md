---
slug: how-ai-image-pricing-works
title: How AI Image Pricing Works
description: AI image APIs charge per image, per size tier or by tokens. A standard 1024x1024 image costs $0.010 to $0.134, at list prices confirmed December 19, 2026.
published: 2026-12-19
category: pricing
image: /writing/how-ai-image-pricing-works/cover.png
imageAlt: Bar chart of the price of one 1024x1024 image on ten AI image models, from $0.010 for MAI Image 2.7 Flash to $0.134 for Nano Banana Pro, with the two OpenAI figures marked as calculated from token rates
---

What does one AI-generated image cost through an API? Between one cent and
about thirteen cents for a standard 1024x1024 picture, depending on the
model, at the vendors' own list prices confirmed on December 19, 2026. The
harder part is that vendors do not all charge in the same unit. Some price
the image, some price a size tier, and some bill by tokens and leave the
per-image figure to you. This article explains the three ways, with real
numbers from PromptSpend's [image price list](https://promptspend.com/images/).

![Bar chart of the price of one 1024x1024 image on ten AI image models, from $0.010 for MAI Image 2.7 Flash to $0.134 for Nano Banana Pro](/writing/how-ai-image-pricing-works/cover.png)

## Three ways vendors charge

**A flat price per image.** The simplest: every picture costs the same,
whatever its size. Alibaba charges $0.016 an image for Qwen Image 2.1 Turbo,
and ByteDance charges $0.018 for Seedream 5.0 Flash.

**A price per size and quality tier.** The vendor publishes a table, and a
bigger or better picture costs more. xAI's Grok Imagine Image 2.0 runs from
$0.04 (1K, low quality) to $0.08 (2K, medium quality). ByteDance's Seedream
5.5 costs $0.020 at 1K, $0.035 at 2K and $0.079 at 3K.

**Tokens.** Google, OpenAI and Microsoft bill image models the way they bill
text: per million tokens. An image is turned into a number of output tokens
that grows with its size and quality, and the rate applies to those. What
differs is how much of the arithmetic the vendor does for you:

- **Google states the per-image price itself.** Nano Banana 2 produces 1,120
  output tokens for a 1K image at $60 per million, and Google prints the
  result, $0.067, next to the rate.
- **OpenAI does not.** Its pricing page lists $30 per million image-output
  tokens for its GPT Image models, and its image-generation guide carries a
  calculator for the token count. A low-quality 1024x1024 image from GPT Image
  2.6 is 824 tokens, so 824 x $30 / 1,000,000 = $0.02472. PromptSpend shows
  that working on every OpenAI figure and labels it as calculated.
- **Microsoft states a price per 1,000 images.** It puts MAI Image 2.7 at about
  $35 and MAI Image 2.7 Flash at about $10 per 1,000 images at 1024x1024.

## What changes the price of one image

**Size.** Bigger images cost more, though rarely in proportion to their
pixels. Google's Nano Banana 3 costs $0.0336 at 1K, $0.0504 at 2K and $0.3402
at 8K, ten times the 1K price.

**Quality.** Where a vendor offers tiers, the spread is wide. GPT Image 2.6
Sunburst costs $0.02472 at low quality and $0.05268 at high quality for the
same 1024x1024 image, and GPT Image 2.5 at low quality is the cheapest image
in the list, $0.00588.

**Input images.** Editing a photo or sending reference pictures can cost
extra. xAI charges $0.01 per input image on Grok Imagine Image 2.0, ByteDance
charges nothing for them on Seedream 5.0 Flash, and Google states $0.0011
(560 tokens) per input image on Nano Banana Pro. On other token-billed models
the input image is billed as input tokens, which the vendors do not convert
to a per-image figure.

**Batch.** Google and OpenAI halve the price for some models when you can wait
for results instead of getting them at once. Nano Banana 3 and every GPT
Image model listed here offer it.

## What a month of images costs

At 1,000 1024x1024 images a month at each vendor's standard tier, the
cheapest current model in the list, MAI Image 2.7 Flash, costs $10. Nano Banana Pro costs $134 for the same
month: more than thirteen times as much. Most models fall between $16 and $67.

Picture quality, speed and what each model is good at differ too, so the
cheapest model is not automatically the right one. But the price gap is large
enough that it is worth checking before you build on one.

## Compare them yourself

The [image price list](https://promptspend.com/images/) has every model's
price at every size and quality, each read from the vendor's own pricing page
with the date it was last confirmed. Its estimator takes your monthly volume,
size, quality and number of input images and prices up to four models side by
side, and the [comparison pages](https://promptspend.com/images/compare/) set
similar models against each other. Image prices are kept apart from the text
model prices, because a price per image and a price per million tokens cannot
be compared directly.
