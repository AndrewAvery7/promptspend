---
slug: alerts
title: Get alerts when OpenAI or Anthropic change API prices | PromptSpend
description: Free alerts when an LLM API price changes, by email, browser notification, Atom feed or a failing CI check. Re-checked every morning, no account.
heading: Get notified when an LLM API price changes
updated: 2026-12-31
---

PromptSpend re-checks the list prices of every vendor it tracks (OpenAI, Anthropic, Google and the [rest](/providers/)) every morning, and can tell you when one moves. Pick a channel below: an email or browser notification, a feed, or a check that fails your build. All of them are free and none needs an account.

## By email or browser notification

On the calculator's [Data & Alerts tab](/#data), choose an email digest or browser notifications. Either can watch everything (text, image and video models) or only the models you pick. An image price is told per image and a video price per second. Email is double opt-in with one-click unsubscribe. It stores your address, the models you follow, how often you want to hear, and when you signed up. A scrambled code from your connection is kept with your record until you confirm.

## In a feed reader

Every change is published to the Atom feed at `https://promptspend.com/feed.xml`, one entry a day: new models, price changes, corrections, and image and video promotions. A correction (PromptSpend's own record was wrong) is labeled apart from a repricing (the vendor changed a rate). Any feed reader, or any chat tool that reads feeds, can follow it.

## In your build

If your code calls a model, the [PromptSpend price check](/github-action/) GitHub Action fails a pull request or a scheduled build when that model changes price or is retired, and prints the old and new rate.

## From your own code

To poll for yourself, the [free pricing API](/api/) returns every price with the date it was last confirmed.

## What it will not do

It reports list prices, not your negotiated rate or your actual bill. When two sources disagree, the price is shown as disputed instead of being quietly settled, and every price links to the vendor page it was read from, so you can check any alert yourself.

More on choosing between these: [Get warned when an LLM changes price or is retired](/writing/get-warned-when-a-model-changes-price-or-is-retired/). Every recorded change so far is on the [price changes page](/changes/).
