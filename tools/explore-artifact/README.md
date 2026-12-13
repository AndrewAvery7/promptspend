# PromptSpend on Claude Explore

The "AI model cost calculator" Claude artifact:
https://claude.ai/artifact/RbzTd7wKbKXA4tB7aY4AHb (slug `c73e06c1-cc54-44ae-a420-34e4afc2aa8e`).
It prices one workload across every current model, cheapest first, and links each model
back to its promptspend.com page.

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
built in, and anyone with the link always gets the latest version.

A Claude cloud scheduled task (runs on Anthropic's servers, so it works with the PC off)
does this twice a day, after the daily price sync:

1. `node tools/explore-artifact/build.mjs --live-file <saved copy of the live page>`.
   (The cloud's artifact tool publishes the page inside an outer page of its own, so the
   live page's fingerprint never matches the built file; `--live-file` sets that outer
   page aside before comparing. The outer page changes nothing a visitor sees.)
   It reads `https://promptspend.com/data/pricing.json`, or the same file on GitHub when
   the site is out of reach, and refuses a file that is malformed, has fewer than 80
   current models, has a model without a price or checked date, or is more than 4 days
   old. A refused file leaves the live page as it was.
2. Only when the last line is `RESULT: changed`, it republishes `index.html` to the artifact.

A new lab from a country with no drawn flag still builds, with a `WARNING` line: add the
flag to `FLAGS` and `COUNTRY` in `template.html`.
