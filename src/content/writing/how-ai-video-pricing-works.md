---
slug: how-ai-video-pricing-works
title: How AI Video Pricing Works
description: AI video is billed per second, per credit or per million video tokens. One second of 720p costs $0.02 to $0.40 on ten models (prices of December 19, 2026).
published: 2026-12-19
updated: 2026-12-29
category: pricing
image: /writing/how-ai-video-pricing-works/cover.png
imageAlt: Bar chart of the price of one second of 720p video on ten AI video models, from $0.020 for Seedance 1.0 Pro Fast to $0.400 for Veo 3.1, with the token-billed models marked as worked out from the vendor's examples
---

What does one second of AI-generated video cost through an API? For 720p, the
ten models in the chart below range from $0.02 to $0.40, at the vendors' own
list prices confirmed on December 19, 2026. A typical clip runs five to
eight seconds, so the choice of model can move the price of a single clip from
about ten cents to more than three dollars. The harder part is that vendors
do not all charge in the same unit. Some price the second, some sell credits,
and some bill by video tokens and leave the per-second figure to you. This
article explains each, with real numbers from PromptSpend's
[video price list](https://promptspend.com/video/).

![Bar chart of the price of one second of 720p video on ten AI video models, from $0.020 for Seedance 1.0 Pro Fast to $0.400 for Veo 3.1](/writing/how-ai-video-pricing-works/cover.png)

## Three ways vendors charge

**A price per second of video.** The simplest, and the most common. Google
prices Veo 3.1 at $0.40 a second at 720p with sound. xAI charges $0.14 a
second for Grok Imagine Video 1.5 at 720p and $0.03 for its Lite version.
Meta's Muse Video 2 is $0.08, and Alibaba's Wan 3.0 Video is $0.10 at 720p.

**Credits.** Runway sells credits at $0.01 each and charges a number of
credits per second: 12 for Gen-4.5, which is $0.12 a second, and 5 for Gen-4
Turbo, which is $0.05. Runway lists one price for every resolution, so the
same figure applies at every size.

**Video tokens.** ByteDance prices Seedance by a count of video tokens, and
Google prices Gemini Omni the same way. The count depends on the picture size,
the frame rate and the length of the clip. BytePlus, ByteDance's cloud,
publishes the formula for Seedance:

tokens = width x height x frames per second x seconds / 1,024

and the rate is stated in dollars per million video tokens. Seedance 1.0 Pro,
for example, is $2.50 per million video tokens. BytePlus works through its own
examples. A five-second clip at 864 x 480 and 24 frames per second is 48,600
tokens, which comes to $0.12. A five-second clip at 1920 x 1088 is 244,800
tokens, which comes to $0.61. The same clip at 1080p uses five times as many
tokens as at 480p, so it costs about five times as much, $0.122 a second
against $0.024. Those per-second figures are PromptSpend's division of
BytePlus's example prices by five seconds, and the site marks them as
calculated.

Newer Seedance models carry higher rates for the larger sizes. Seedance 2.6 is
$11.7 per million video tokens at 720p and $12.8 at 1080p. BytePlus's own
worked examples (16:9, 24 frames per second, five seconds, no input video)
come to $0.253 a second at 720p, $0.622 at 1080p and $1.011 at 4K. The 4K
token rate, $5.2 per million video tokens, is lower than the 1080p rate, but
a 4K frame has four times the pixels of a 1080p frame, so the clip still costs
more.

Google's Gemini Omni 1.2 Flash sits between the two approaches. Its pricing page
gives $12 per million video tokens and 5,792 output tokens for each second of
720p video, sound included, and states the result itself: approximately $0.07
a second. A check of the arithmetic agrees: 5,792 x $12 / 1,000,000 is
$0.0695.

## What changes the price of a second

**Resolution.** A bigger picture costs more, though not always in proportion.
Alibaba's Wan 3.0 Video doubles at each step: $0.05 at 480p, $0.10 at 720p and
$0.20 at 1080p. xAI's Grok Imagine Video 1.5 Lite goes from $0.03 at 720p to
$0.14 at 1080p, more than four times as much. Google's Veo 3.1 charges the same
$0.40 at 720p and 1080p with sound, and $0.60 at 4K.

**Sound.** Where a vendor prices sound separately, it is a large part of the
bill. Veo 3.1 is $0.40 a second with sound and $0.20 without it at 720p, so
sound doubles the price. Veo 3.1 Fast is $0.10 with sound and $0.08 without,
and Veo 3.1 Lite is $0.05 and $0.03. Other vendors in the list do not split
sound out in their pricing, so the chart shows their single price.

**Input video.** Extending or editing a clip means sending video in, and
vendors bill that differently. xAI charges $0.01 per second of input video on
Grok Imagine Video, plus $0.002 per input image. Meta charges $0.08 per second
of input video on Muse Video 2, the same as its output rate. Alibaba bills
input seconds at the output rate on Wan 3.0 Video, but gives HappyWan Prime
a lower input rate: $0.084 a second at 720p against $0.14 for the output. For
Seedance, input seconds count in the token formula, so a clip that carries a
source video is billed on the input seconds and the output seconds together.

**Introductory offers.** Launch prices change within days. FLUX 3.1 Video was
listed at half price until December 23, 2026; on December 29 Black Forest Labs'
page showed 25% off until January 6 instead. PromptSpend shows the standard
price, which applies once an offer ends: FLUX 3.1 Video Fast is $0.10 a second
at 720p.

**Batch.** BytePlus's pages record a batch rate at half the standard price for
Seedance 1.0 Pro and Seedance 1.0 Pro Fast, for jobs that can wait.

## What a month of video costs

Take 100 clips a month, each eight seconds long, at 720p. That is 800
seconds of video. At each vendor's list price per second:

| Model                       | Price per second | 8-second clip | 100 clips |
| --------------------------- | ---------------- | ------------- | --------- |
| Grok Imagine Video 1.5 Lite | $0.03            | $0.24         | $24       |
| Veo 3.1 Lite (with sound)   | $0.05            | $0.40         | $40       |
| Veo 3.1 Fast (with sound)   | $0.10            | $0.80         | $80       |
| Runway Gen-4.5              | $0.12            | $0.96         | $96       |
| Seedance 2.6                | $0.253           | $2.02         | $202      |
| Veo 3.1 (with sound)        | $0.40            | $3.20         | $320      |

The most expensive month in the table costs a little over thirteen times the
cheapest. Without sound, Veo 3.1 would be $160 for the same month. Picture
quality, motion, how well a model follows the prompt and how many tries you
need to get a usable clip all differ too, so the cheapest model is not
automatically the right one, and a model that needs three attempts costs three
times its price per clip.

## Caveats worth knowing

**Google does not define its unit.** Google's pricing page lists Veo at a price
"/ 1 count" and never says what a count is. Google's provisioned-throughput
documentation counts Veo in output video seconds, so PromptSpend shows the Veo
prices per second and flags them for review until the pricing page says so.

**Some Veo models are retired.** Google's model-versions page lists Veo 3,
Veo 3 Fast and Veo 2 as retired on June 30, 2026, and points to Veo 3.1
instead, although the pricing page still shows their prices. PromptSpend
lists them as deprecated and does not build comparison pages for them.

**Token-billed figures are worked out, not printed.** Where a vendor bills by
video token and publishes a worked example, PromptSpend uses the vendor's own
number and says so. Where it divides an example by its length, the figure is
marked as calculated. Either way, your clip's real price depends on its exact
size, frame rate and length.

## Compare them yourself

The [video price list](https://promptspend.com/video/) has every model's
price at every resolution, each read from the vendor's own pricing page with
the date it was last confirmed. Its estimator takes your number of clips, seconds
per clip, resolution, sound and seconds of input video, and prices several
models side by side, and the
[comparison pages](https://promptspend.com/video/compare/) set similar models
against each other, for example
[Seedance 2.6 against Veo 3.1](https://promptspend.com/video/compare/bytedance-seedance-2-6-vs-google-veo-3-1/).
Video prices are kept apart from the text model prices, because a price per second
and a price per million tokens cannot be compared directly.
