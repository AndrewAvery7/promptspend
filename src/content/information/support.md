---
slug: support
title: Support | PromptSpend
description: Help with PromptSpend estimates, pricing freshness, private pasted text, sharing, accessibility, alerts, and app troubleshooting.
heading: PromptSpend Support
updated: 2026-12-29
---

PromptSpend helps you estimate, compare, explain, and reduce LLM API cost. The estimates use published prices and the workload assumptions you provide; actual provider bills can vary.

## Contact

For app help, feedback, or feature requests, email [info@promptspend.com](mailto:info@promptspend.com). For a security vulnerability, email [security@promptspend.com](mailto:security@promptspend.com) instead of posting it publicly.

When reporting a problem, include the app version, device model, operating-system version, screen name, what you expected, what happened, and exact reproduction steps. A screenshot is helpful when it does not reveal sensitive information. Do not send private prompts, API keys, credentials, or customer data.

## Pricing will not load

Confirm the device can reach the internet and try again. PromptSpend may use a previously validated catalog for no more than 24 hours when a refresh fails. It will not silently use an older catalog for a new estimate. Current catalog and source-check status are available at [promptspend.com/data/pricing.json](https://promptspend.com/data/pricing.json) and [promptspend.com/data/sync-status.json](https://promptspend.com/data/sync-status.json).

## A token count looks different

Pasted-text counts in the native app are deliberately labeled as estimates until exact tokenizer parity is proven on supported devices. Different model families can tokenize the same text differently, so Compare calculates a workload separately for every selected model. For a known production count, choose Enter tokens and use the provider's billed or tokenizer-reported values.

## Sharing or export does not open

Check that sharing is allowed on the device and that at least one compatible destination is installed. PromptSpend previews the result before sharing. Raw pasted text is excluded. Temporary export files are created only to complete the share operation and are not uploaded by PromptSpend.

## Delete your data

PromptSpend has no accounts, so there is no account to delete. This is how to remove each kind of data.

- **Price alerts.** Open the unsubscribe link in any alert email, or delete the subscription in the app, in Data & Alerts. Both delete your email address, your choices and the models you follow from our alert service.
- **Data on your phone.** Delete saved scenarios from the saved-scenarios sheet. To remove everything, uninstall the app or clear its storage in your phone's settings.
- **Data in your browser.** Clear the data for promptspend.com in your browser's settings.
- **Statistics and recordings already sent.** Email [info@promptspend.com](mailto:info@promptspend.com) and ask us to delete them from Google Analytics or Microsoft Clarity. They carry a random ID, not your name. The [privacy policy](/privacy/) says where to find that ID on the website. The app does not show its ID, so we may not be able to pick out your app statistics. They expire 14 months after your last use.
- **Data Meta or LinkedIn holds.** Use [Facebook's ad preferences](https://www.facebook.com/adpreferences/) or [LinkedIn's advertising data settings](https://www.linkedin.com/mypreferences/d/settings/data-for-ads).

You can also ask what we hold about your email address. Write from that address, so we know it is yours.

## Stop statistics and tracking

**In the app.** Turn off Share usage statistics in Data & Alerts, under Privacy & support. The app stops sending statistics to Google and Meta at once, deletes the analytics ID and data it keeps on the phone, and remembers the choice. The Facebook SDK's own random ID stays on the phone until you uninstall the app.

To stop only the advertising identifier on an iPhone, go to Settings > Privacy & Security > Tracking. On Android, delete or turn off the advertising ID in Settings > Privacy > Ads, or Settings > Google > Ads.

**On the website.** The website has no setting to turn off Google Analytics, Microsoft Clarity, Ahrefs or its Meta and LinkedIn advertising tags, and it does not treat Global Privacy Control as an opt-out. You can block them in your own browser with a content blocker, or block Google's with its opt-out add-on. The [privacy policy](/privacy/) explains what each one collects.

## Alerts

The native app can create, confirm, review, change, and delete an optional email price-alert subscription. Request a six-digit management code in Data & Alerts, enter the code from your email, and update the cadence or followed models directly in the app. The code expires after 10 minutes; the resulting in-app management session expires after 30 minutes. Every alert email also includes an unsubscribe link. The first public release does not register for native push notifications; browser-push subscriptions remain a website feature.

## Accessibility

The [accessibility page](/accessibility/) says what works, what does not yet, and how it was tested. To report a barrier, email [info@promptspend.com](mailto:info@promptspend.com) with the screen, the device, the assistive technology and the steps.

## Open source

PromptSpend's source and issue tracker are public at [github.com/AndrewAvery7/promptspend](https://github.com/AndrewAvery7/promptspend). Public issues must not contain secrets, private prompts, personal information, or unannounced security vulnerabilities.

## Terms and company

PromptSpend is a product of Crestwood Holdings Management LLC. The [terms](/terms/) are short, and the [about page](/about/) says how prices are checked.
