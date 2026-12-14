# PromptSpend on Claude Explore

The "AI Model Cost Calculator: Compare LLM API Prices" Claude artifact (renamed 14 Dec 2026 from "AI model cost calculator"):
https://claude.ai/artifact/RbzTd7wKbKXA4tB7aY4AHb (slug `c73e06c1-cc54-44ae-a420-34e4afc2aa8e`).
It prices one workload across every current model, cheapest first, and links each model
back to its promptspend.com page.

What a visitor can do:

- Pick a workload or type their own numbers, and see the monthly cost on one model, with a
  summary card (price range for the job, three cheapest models, where their pick ranks).
- Enter a monthly budget: the page says whether the job fits, how many requests a day the
  budget buys on each model, and can hide models over budget.
- Put up to three models side by side (monthly cost, rates, cache and batch prices,
  context window, score, cost per score point, budget fit).
- Sort the full list by price, best value (monthly cost per capability score point) or
  score, and filter by lab, score and minimum context window.
- Switch on older models a lab still sells (status `legacy` in `pricing.json`). Retired
  models are never included. The list's bars use a log scale so cheap models stay visible.

- `template.html` is the page. `build.mjs` fills it with prices and writes `index.html`
  (not committed: it is generated on every run).
- Colors are the website's own (`src/styles/tokens.css`, cobalt accent, light and dark).
  If the palette changes, copy the new values into the `:root` block of `template.html`.
- Costs use each lab's regular price; promotions are shown as a note. Cache writes and
  per-turn conversation growth are left out.
- `template.html` is excluded from Prettier because `build.mjs` fills its
  `/*DATA*/null` marker by exact text.

## How the prices stay fresh

Artifact pages cannot fetch other websites, and an artifact's own database only works for
signed-in visitors. So the page itself is rebuilt and republished with that day's prices
built in.

Visitors do not get a republished version straight away. Once the artifact is shared and
on the Claude profile, the public link and profile show a pinned version (checked
13 Dec 2026). A new version reaches them only after the owner opens Share > Profile, clicks
"Update to latest version", and Anthropic approves it (shown as "Pending" until then).
Neither the cloud task nor the artifact tools can press that button. So the cloud task keeps
the owner's copy current, and the public copy moves forward each time the owner submits
an update. The page says how old its prices are, and once they are more than a day old it
tells visitors to check promptspend.com.

A Claude cloud scheduled task (runs on Anthropic's servers, so it works with the PC off)
does this twice a day, after the daily price sync:

1. `node tools/explore-artifact/build.mjs --live-file <saved copy of the live page>`.
   (The cloud's artifact tool publishes the page inside an outer page of its own, so the
   live page's fingerprint never matches the built file; `--live-file` sets that outer
   page aside before comparing. The outer page changes nothing a visitor sees.)
   It reads `https://promptspend.com/data/pricing.json`, or the same file on GitHub when
   the site is out of reach, and refuses a file that is malformed, has fewer than 80
   current models, has a model without a price or checked date, or is more than 4 days
   old. A refused file leaves the live page as it was. (The 80 counts current models only;
   the older models switch adds on top.)
2. Only when the last line is `RESULT: changed`, it republishes `index.html` to the artifact
   (the owner's copy; see above for the public one).

A new lab from a country with no drawn flag still builds, with a `WARNING` line: add the
flag to `FLAGS` and `COUNTRY` in `template.html`.
