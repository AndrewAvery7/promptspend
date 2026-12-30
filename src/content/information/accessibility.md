---
slug: accessibility
title: Accessibility | PromptSpend
description: How accessible PromptSpend's website and apps are today, what was tested and how, the problems we know about, and how to report a barrier.
heading: Accessibility
updated: 2026-12-29
---

We want everyone to be able to check a price and finish an estimate. Our goal is the Web Content Accessibility Guidelines (WCAG) 2.2, level AA. **We do not meet all of it yet.** This page says what works, what does not, and how we know.

## What has not been tested

Nobody who uses a screen reader every day has tested PromptSpend for us yet. We have not finished testing on real phones either. What follows comes from automated checks, keyboard use and reading the code. Those find many problems, but they do not show what using the product is really like.

## How we test

- **Automated checks on the website.** Every change is checked with axe, a standard accessibility tool, against WCAG 2.1 levels A and AA. It runs on the calculator's screens and on at least one page of every kind, at four screen widths, in light and dark colors.
- **Keyboard and code review.** In December 2026 the live website was used by keyboard alone, at 200% and 400% zoom, with reduced motion and with high contrast colors forced on. The code of the website and the apps was read against WCAG 2.2.
- **Automated checks on the apps.** Tests cover text contrast in all 16 color choices, the names of controls, and the messages the app speaks.

The review was done with AI tools, not by an outside accessibility firm. This is our own assessment, not a formal conformance report.

## What works

- You can reach and use the controls with a keyboard, and the one in focus has a visible outline.
- The website fits a narrow window or 400% zoom without sideways scrolling of the page. Wide tables scroll on their own.
- Every number box can be cleared and typed into. You do not have to use a slider.
- Color is not the only signal: labels such as "Cheapest" and "Retired" are words.
- Animation stops when your device asks for reduced motion.
- Price charts have a table with the same figures.
- In the apps, text grows with your phone's text size, and the moving price bar has a pause button.

## The main problems we know about

On the website:

- When you change a number, the new cost is not announced to a screen reader.
- On the Estimate screen, a keyboard user must pass a long list of models to reach the workload. Typing in the model search shortens it. The home page's "Change these numbers" link goes to that list, not past it.
- Each lesson on the Learn screen is one large button with its heading inside, so a screen reader may read it all as one long name.
- The search window does not tell a screen reader which result is highlighted.
- The moving price bar has no pause button. It does stop with reduced motion.
- When you move between screens or start the guided tour, keyboard focus does not always follow.
- Some input borders are faint, and so is the gray hint text in the search box. In a few color choices, some buttons on price pages are hard to read.
- With Windows high contrast on, some selected choices are hard to see.
- The bar at the bottom of the screen can cover the control in focus. In the model list, a company's heading can cover it too.
- On Compare, the small box that shows a model's price on the chart does not close with the Escape key.

In the apps:

- At very large text sizes, the labels on the bottom tabs stay small. Your phone limits them.
- The labels inside a receipt picture do not grow. The same facts can be shared as text.

We aim to fix these. This page changes as they are fixed.

## If something blocks you

Email [info@promptspend.com](mailto:info@promptspend.com). Tell us the page or screen, what you tried to do, and the device, browser and assistive technology you use. If you need a price or an estimate in the meantime, ask in the same email and we will try to send it as plain text.

The same prices are also available without the calculator: as [plain pages](/models/), as a [spreadsheet file](/data/) and through the [API](/api/).

See also [support](/support/), [who runs PromptSpend](/about/) and the [privacy policy](/privacy/).
