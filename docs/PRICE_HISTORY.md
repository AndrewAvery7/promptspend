# Price history dataset

`price-history.csv` is every rate PromptSpend has published for an LLM API,
one row per rate that appeared, moved, was restated or went away, from the
first catalog (2026-08-02 UTC) onwards. It is the table form of
[`pricing-changelog.md`](pricing-changelog.md), and it reproduces that
changelog's model additions and rate changes exactly.

**Live copy:** every site build publishes the same table, up to the commit
being built, at
[`promptspend.com/data/price-history.csv`](https://promptspend.com/data/price-history.csv)
and as JSON at
[`/data/price-history.json`](https://promptspend.com/data/price-history.json)
(`{ schemaVersion, firstDate, lastDate, rows }`, the rows in the columns below).
It is what `get_price` with `as_of` reads, and what the
[Atom feed](https://promptspend.com/feed.xml) is built from, which is why the
feed labels a `correction` apart from a `price` change. The build refuses a
shallow git checkout rather than publish a history that starts on the day it
was cloned.

**Archived on Zenodo:** version 2026-10-05 is
[doi:10.5281/zenodo.23170741](https://doi.org/10.5281/zenodo.23170741) (380
rows, 82 models, 12 providers, 2026-08-02 to 2026-10-03).

It is built by replaying every version of `public/data/pricing.json` on the
`main` branch, in order, through the same comparison the daily sync uses to
write the changelog:

```sh
npm run export:price-history                  # history up to origin/main
npm run export:price-history -- --ref v0.7.0  # history up to a tag
```

Every row names the commit that published it, so any figure can be checked
against the full catalog as it stood that day:
`git show <commit>:public/data/pricing.json`.

## Columns

| Column                 | Meaning                                                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `date`                 | UTC date (`YYYY-MM-DD`) of the commit that published the change. The daily sync is scheduled for 07:17 UTC and often starts hours later.                                                                                          |
| `commit`               | Full SHA of that commit in `github.com/AndrewAvery7/promptspend`.                                                                                                                                                                 |
| `model_id`             | PromptSpend's stable model id, e.g. `claude-sonnet-5`, `deepseek-deepseek-v4-flash`.                                                                                                                                              |
| `model_name`           | Display name at the time of the change.                                                                                                                                                                                           |
| `provider_id`          | Provider id, e.g. `anthropic`, `openai`, `deepseek`.                                                                                                                                                                              |
| `provider_name`        | Provider display name.                                                                                                                                                                                                            |
| `change`               | What happened — see below.                                                                                                                                                                                                        |
| `field`                | Which rate. Dotted for nested tiers: `longContext.input`, `intro.until`.                                                                                                                                                          |
| `old_value`            | The value before the change. **Empty means the rate was not recorded** on that side — not zero, and not free.                                                                                                                     |
| `new_value`            | The value after the change. Empty means not recorded after it.                                                                                                                                                                    |
| `unit`                 | `USD per 1M tokens` for every token rate; `USD per 1M tokens per hour` for cache storage; `multiplier` for `batchDiscount` and `batchCachedInputDiscount` (0.5 = half price); `tokens` for a threshold; `date` for `intro.until`. |
| `source`               | Where the published value came from: `vendor` (read by hand or by the daily check from the vendor's own page), `litellm` or `openrouter` (aggregator catalogs).                                                                   |
| `source_url`           | The vendor page the value was verified against, when it was. Empty for aggregator-sourced rows.                                                                                                                                   |
| `provider_pricing_url` | The provider's main pricing page at the time.                                                                                                                                                                                     |

### Fields

`input`, `output` — base rates. `cachedInput` — a cache read (hit).
`cacheWrite` — writing a prompt cache (the 5-minute tier where a vendor has
several). `cacheWrite1h` — the same write with a one-hour lifetime, recorded
since 2026-10-29. `cacheStoragePerMillionTokenHour` — a separate cache-residency
charge. `batchDiscount` — multiplier for the batch API; `batchCachedInputDiscount`
— the multiplier for cached input in batch, where it differs. `intro.*` — a
promotional rate and the date it ends. `longContext.*` — the rates that
replace the base ones once a request's input passes `thresholdTokens`.

### `change`

| Value        | Meaning                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listed`     | The model entered the catalog. One row per rate it arrived with.                                                                                           |
| `price`      | The vendor changed what it charges: a rate already recorded took a different value.                                                                        |
| `correction` | A rate moved in PromptSpend's record only: our own mistake, or its fix. See [How a correction is told apart](#how-a-correction-is-told-apart).             |
| `coverage`   | A rate PromptSpend was not recording appeared (or one stopped being recorded) on a model that stayed. Nobody's bill moved; the coverage did.               |
| `delisted`   | The model left the catalog. One row per rate it carried. Rare: since 2026-09-29 retired models are archived with `status: deprecated` rather than removed. |

For a study of vendor repricing, filter to `change = price`.

#### How a correction is told apart

A changed rate is a `price` unless one of these holds:

1. **Its source changed in the same commit.** PromptSpend read a better page.
2. **A promotion was added or dropped in the same commit, and the price in
   force that day stayed the same.** The promotion was re-recorded; nobody's
   bill moved.
3. **A person ruled on it.** Some cases cannot be told from the catalog, such as
   a community price list fixing its own mistake. They are listed in
   [`scripts/lib/price-history-rulings.ts`](../scripts/lib/price-history-rulings.ts)
   with the vendor page that settles each one. A ruling beats the two rules and
   works in both directions.

Rules 2 and 3 date from 2026-12-29. They changed the label, and nothing else, of
25 rows:

| Date       | Model                                  | Rows | Was          | Now          | Why                                                                   |
| ---------- | -------------------------------------- | ---- | ------------ | ------------ | --------------------------------------------------------------------- |
| 2026-08-16 | Claude Sonnet 5                        | 4    | `price`      | `correction` | Our mistake: the promotional price was written over the list price    |
| 2026-08-22 | Claude Sonnet 5                        | 4    | `price`      | `correction` | The fix for it                                                        |
| 2026-08-30 | Grok 3, Grok 4, Grok 4.1 Fast          | 8    | `price`      | `correction` | xAI had billed these retired models at the new rate since 2026-05-15  |
| 2026-10-03 | Amazon Nova 2 Pro                      | 3    | `price`      | `correction` | The price list moved from Amazon's Priority tier to its Standard tier |
| 2026-10-21 | Mistral Large 4 (listed under two ids) | 6    | `correction` | `price`      | Mistral's two-week launch discount ended                              |

Copies exported before that date, the Zenodo version included, carry the old
labels.

## What this data is, and is not

It is a record of **what PromptSpend published**, with the provenance needed
to judge each figure. It is not an independent record of what vendors charged,
and four things follow from that:

1. **`listed` is not a launch date.** It is the day PromptSpend started
   tracking the model. The 70 models in the first catalog all carry
   2026-08-02 (the initial commit landed at 22:02 on 2026-08-01, US Central).
2. **Aggregator rows inherit aggregator errors.** Rows with `source` `litellm`
   or `openrouter` are what those catalogs said that morning; PromptSpend
   flags disagreements between them for review rather than resolving them
   silently, but an unflagged aggregator figure has not been read off the
   vendor's page.
3. **PromptSpend's own mistakes are in the record, and so are their fixes.**
   The dates and values are never rewritten. One case: on 2026-08-16 (`ee9939c`)
   `claude-sonnet-5` was recorded as a flat $2 / $10 when Anthropic was
   charging $3 / $15 with a promotional $2 / $10 until 2026-08-31; it was
   restored on 2026-08-22 (`1d3cd68`). Those two dates are not Anthropic
   repricing, and both are labeled `correction`. The move to $2 / $10 on
   2026-09-01 is a `price`: Anthropic dropped the $3 / $15 it had announced.
4. **Not every rate is compared.** Promotional cache rates
   (`intro.cachedInput`, `intro.cacheWrite`) and regional or tiered tables
   that the catalog does not model are outside the comparison, so changes to
   them do not appear.

Non-price changes — names, context windows, review flags, status — are in the
changelog but not in this file.

## License and citation

From 30 October 2026 the data (`price-history.csv` and `.json`) is released
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): you may use
it for anything, including commercially, as long as you credit PromptSpend
with a link to <https://promptspend.com>. A suggested credit line is
"Prices: PromptSpend (promptspend.com)".

Copies published before that date keep their public-domain dedication under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), and a CC0
dedication cannot be withdrawn. That covers the archived 2026-10-05 version
(DOI `10.5281/zenodo.23170741`) and the copy on Hugging Face. To cite a fixed
version, use its DOI. The code that generates the
file is MIT, like the rest of the repository.
