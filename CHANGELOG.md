# Changelog

Notable changes to the application. Changes to the **data** — prices moving,
models arriving, rows being flagged — are recorded separately and automatically
in [docs/pricing-changelog.md](docs/pricing-changelog.md), because they happen
on their own schedule and are not releases.

## Unreleased

### Added

- **A calculator other sites can put on their pages.** `/embed/` has the HTML for a blog column or a phone. It has no
  sign-up, no visit tags and no storage, and links back with the reader's own figures. It is the only page of ours that
  can be framed.
- **Speech and re-ranking prices.** `/speech-to-text/`, `/text-to-speech/` and `/reranking/` list what each vendor
  charges, link its page, and work out a month's bill from your own minutes, characters or searches with the sum shown.
- **New image and video models are announced like text ones**: on `/changes/`, in the Atom feed, in `data/changes.json`
  (`addedMedia`) and in the Monday post, each priced per image or per second. Their new and changed pages are submitted
  to IndexNow after every deploy.
- **Image and video price changes, corrections and retirements are announced too**, on `/changes/`, in the Atom feed and
  in `data/changes.json` (`repricedMedia`, `correctedMedia`, `removedMedia`), each with its own unit.
- **Price alerts cover image and video models**, by email and browser notification, in the same messages as text models
  and in their own units. "Everything" now includes them, and the sign-up's list offers them by name.
- **The phone app's alert list offers image and video models too**, and saving there keeps any followed on the website.
- **Image and video promotions are listed** on `/changes/`, in the Atom feed and in `data/changes.json`
  (`promotedMedia`) when they start, change, are extended or end.
- **The GitHub Action says what a pull request does to the AI bill.** Commit a list of workloads and each pull request
  that changes it gets one comment, "AI cost change: +$420/month (+38%)", with before and after per workload, and can
  fail above a budget (`github-action/cost.mjs`).
- **The two Claude token ratios are measured once a month** with Anthropic's own counter, on fixed texts. A gap of more
  than 5% opens an issue; no ratio or price changes by itself (`check-claude-token-ratio.yml`).
- **`@promptspend/mcp` 0.1.12** brings the installed MCP server level with the site. No tool was removed or renamed, and
  nothing new is required.
  - `estimate_cost` can price an agent run step by step (`tool_result_tokens`, `success_rate`), caching from two plain
    questions (`reuse_history`, `shared_system_prompt`), off-peak hours (`off_peak_share`) and retries (`retry_rate`).
  - Estimates with caching change: tokens written to a cache are billed at the write rate, in place of the input rate,
    and count toward `input_share_of_cost`. Yearly figures cover the next 12 months, so a promotion counts only until it
    ends.
  - `get_price` adds input limits and their source, announced price changes, other published rates, and a warning when
    only one feed reports a new price. It says when a vendor publishes no cached-input price.
  - Specialized models are labeled and never offered as a swap for a general one. Asking for an image or video model
    points to that section of the site instead of suggesting unrelated text models.

### Changed

- **The phone app's examples are the website's.** The app had its own five, with other names and numbers, so "Customer
  support" there and "Support chatbot" here were different bills. Both now read one list
  (`packages/core/src/example-workloads.ts`), and picking one leaves people and revenue alone, as on the site. Estimates
  already saved or shared keep their numbers. The app opens on the first example, so saving it unchanged now suggests
  "Support chatbot", not the model's name. The Claude Explore calculator has the same five.
- **The app's help says what the statistics switch does not stop**: on iPhone, Google's code still registers its random
  installation ID the first time the app opens, as the privacy policy says. Two developer notes said "nothing" is sent.
- **The caching line on a cost card adds up** (2026-12-30). The saving it names is now the difference between the two bills
  printed beside it. It could be a dollar off.
- **The sitemap dates the hand-written pages by their words** (2026-12-30). `/receipt/` and `/alerts/` kept old dates because
  somebody had to remember to type a new one; the page ledger now records them like every other page.
- **One set of example workloads** (2026-12-30). "Support chatbot" and the calculator's other starting examples had their
  own numbers, so the same name showed one bill in the calculator and another on the price pages. The calculator now uses
  the pages' examples, before caching, batch prices or repeats. Links and estimates made earlier keep their own numbers.
- **A calmer "Listed on" wall in the footer** (2026-12-30). The same 21 directory badges, on the same pages and in their
  own colors, now sit at one gap under a plain heading. The cards share one height; the four solid-color MCP-directory
  strips are smaller, together on a line of their own.
- **Text, Images and Video appear once on the home page** (2026-12-30), as the header's buttons. The three cards under
  them said the same thing, and the first answer now sits higher on a computer.
- **The phone app's main screens were rebuilt** (not yet on phones: it goes out as an app update). Home opens on the
  monthly cost, Estimate fits on one screen, Compare ranks up to four models with a bar each, Prices has its own tab, and
  Settings opens from the gear. On an iPad the total stays beside the inputs.
- **The phone app asks the website's two caching questions** (goes out with the same app update) and gives the same bill
  for the same answers. A link shared from the website opens in the app with every setting it was priced with.
- **The phone app keeps showing the last prices after a day without internet** (same app update), with the day they were
  checked on every screen that shows a price and on shared cards. Before, it hid them.
- **One license for all the data: CC BY 4.0** (2026-12-29). The price catalog and the free-tier facts were MIT while the
  price history and the API's answers were CC BY, and pages disagreed about which was which. Use any of it for anything,
  including commercially, and credit PromptSpend, for example "Prices: PromptSpend (promptspend.com)". Copies you already
  have keep the terms they came with. The code stays MIT.
- **The pricing API has a published fair-use limit**: 120 requests a minute from one address, 600 a minute at `/mcp`,
  then a 429 that says when to retry. Badges are not limited.

### Fixed

- **The caching tip agrees with the cost card.** "The cache assumption saves" could be a dollar off the card beside it
  ($3,165 against $3,166 for Claude Sonnet 5 at 2,517 chats a day, 90% cached). Both are now the difference of the two
  bills as printed, on the site and in the phone app.
- **`/app/` is dated by its words**, like `/receipt/` and the information pages. Its date was typed by hand and still said
  September 23 after the page changed on December 29.
- **A button pressed while the page is coming to life works.** Pressed on the pre-drawn page and let go on the live one,
  it got no click from the browser and did nothing, mostly on slow computers.
- **Chinese text on Claude was estimated at too few tokens.** The calculator used 1.5 characters per token for Claude
  up to 4.6 and 1.15 from 4.7. Anthropic's own counter, on five Chinese texts of different kinds (Simplified and
  Traditional), gave 0.83 to 0.92, and 0.88 taken together, on both groups, so a Chinese prompt was priced 41% and 24%
  too low. Both now use 0.88. The same measurement on nine English, code and JSON texts shows what 3.6 and 2.8 are: a
  middle figure for mixed text (plain English 3.9 to 4.9 and 2.9 to 3.5 characters per token, code and JSON 2.5 to 3.1
  and 1.9 to 2.5). Those two are unchanged, and the model pages and the Claude cost page now say so. The monthly check
  judges what the site claims: the ordinary figure on prose, code and JSON together, the Chinese figure on the Chinese
  texts together.
- **Claude estimates tell plain English from code.** One figure for everything (3.6 characters per token up to Claude
  4.6, 2.8 from 4.7) was 18% to 24% too high for plain English and about 21% too low for code and JSON. A pasted text is
  now read line by line and each part counted with its own measured figure: plain English 4.45 and 3.30, code and JSON
  2.82 and 2.21. The count says what the text was read as ("read as code"). On eight texts the rule had never seen, the
  average miss fell from about 16% to about 7.5%; a C# file with deep indentation and a prompt with a code block came
  out worse (up to 21% too high). A text too short to tell, and a typed count, keep the middle figure. The two new
  numbers are optional fields in the price file (`proseCharsPerToken`, `codeCharsPerToken`); the app and the MCP server
  pick them up with their next release. The monthly check now judges each figure on its own texts.
- **Japanese on Claude has its own figure.** It shared the Chinese one, which would now have priced it about 20% too
  high. Four Japanese texts (mostly hiragana, mostly kanji, many loanwords, general) gave 1.05 to 1.13 characters per
  token on both groups, and 1.07 together. A text where more than one CJK character in twenty is kana is now counted at
  1.07 (`japaneseCharsPerToken`, an optional field in the price file; the app and the MCP server pick it up with their
  next release and use the Chinese figure until then).
- **The bill checker reads OpenAI's activity export in full**: the total split by service tier, a plain line when OpenAI
  marks rows as its free data-sharing tier, 12-hour cache writes at their own price, and no more listing of columns that
  are part of another. It suggests another model only when that is cheaper at its standard price, and says when a
  promotional price ends and what follows.
- **The open-data page explains why the price file has one more row than the site counts models** (2026-12-29).
  `gpt-5.6` is a second name for GPT-5.6 Sol, so the file has a row for it and the pages count the model once. The page
  used to say the file held 222 models; the accuracy page and `llms.txt` now carry the same note.
- **The evidence file quotes the model's own line first.** For the last model in a vendor's table, the check could quote
  a matching price from the row below. It did for MAI Code 2 Flash's standard output price.
- **Our own corrections are no longer counted as vendor price changes** (2026-12-29). The price history marked 19 rows
  as the vendor's that were ours: Claude Sonnet 5 on August 16 and 22, three retired Grok models on August 30 and Amazon
  Nova 2 Pro on October 3. Six rows for Mistral Large 4 on October 21 had the opposite fault. Labels only: no date or
  price changed. `get_price` with `as_of` no longer calls a past price wrong when a later mistake was made and undone.
- **A crafted lockfile can no longer add a false result to the GitHub Action.** Names that could not be model ids are
  ignored.
- **A page opened just before a release keeps working.** The scripts and styles of the last three days' releases stay on
  the site (`scripts/keep-previous-assets.mjs`).
- **The page-speed check notices a slowdown.** It judges the middle of three runs instead of the best, against limits
  near what the pages really measure, covers the Receipt, the token counter and an article, and reports what outside
  services add.
- **No cached-input price where the vendor publishes none** (2026-12-29). Mistral's price table shows a dash under
  "Cached input" for Ministral 3 (3B, 8B, 14B) and Mistral Small 4; the site had carried a tenth of the input rate from a
  community feed. Those figures are gone. Pages, the API (`noCachedInputPrice`), the MCP server and the VS Code extension
  say the price is not published, and estimates count cached tokens at the input rate.
- **Free tiers**: Mistral's split between Vibe and API usage now covers its Max plan too. Xiaomi's top-up rule had been
  marked "under review" by mistake: the daily check could be handed a stored copy of a page, and now always reads it live.
- **"Nothing changed" is now only said when nothing changed.** The API's ETag was made from the catalog's timestamp, so
  on the morning a promotion ended a caller holding yesterday's answer was told it was current.
- **API answers say when part of a request was ignored**, such as `?limit=5` or a misspelled provider.
- **A price that only came off a community feed says "seen", not "verified".** The date on those rows means the feed
  still listed them. Fixed on the site, in the spreadsheet export, the API, the MCP server, the VS Code extension and the
  app, and the API's flat price list gains a `source` column.
- **DeepSeek pages say their price is the peak one**, and print the off-peak price and its UTC hours.
- **Other published rates are listed on model pages**: OpenAI's 12-hour cache writes and its discounts for background
  requests. Estimates do not use them.
- **Announced price changes count from their day.** Google charges for writing the cache on Gemini 4 from January 12,
  2027; those pages say so and 12-month figures include it.
- **Prices added and removed, each read on the vendor's page:** MiniMax M4 Highspeed, Qwen 4 cache writes, and no more
  cache-storage price on GPT-5.6 Terra, which OpenAI does not charge.
- **README price badges print the rate as published**; $0.035 used to show as $0.04.
- **Provider pages name only models still on sale as cheapest and dearest.** Several answers named a retired model, or one
  of two models sharing the top price.
- **Comparisons say which rate decides a bill from the dollars, not the tokens.** Most "the input rate decides" sentences
  were wrong, because output costs several times more per token. Each now gives output's share of both bills.
- **"This scenario would not run as described" no longer heads a plain cost note.** Cache storage the estimate leaves out
  is listed under "Not included in this estimate".
- **The headline price spread, the price map and "cheapest input today" use the prices in force**, promotions included,
  which are the ones the table beside them shows.
- **Rates print at the precision the vendor published** ($0.0036, not $0.004), and the calculator names input as the
  biggest lever when input is most of the bill.
- **"Start from an example" picks its models from the live catalog**: each vendor's most capable model in the example's
  price tier. The old lists suggested a retired model and several their vendors had replaced.
- **Prices when the live list fails.** If today's list cannot be loaded within eight seconds, the calculator shows the
  copy saved with the site, says what day it is from, and offers to try again. A late status file no longer holds up
  the page, and one damaged row no longer hides every other price.
- **A lighter start.** The price list is asked for as soon as the page opens, and Compare, Learn and Data are fetched
  when first opened, so the home page loads 89 KB of script instead of 104. The size check now has a limit for each
  kind of page; before, it added up every script on the site.
- **The CSV download can be checked by hand.** It names the whole workload and links back to it, and every row has
  the rates that priced it: the rate in force, the list rate and the date a promotion ends, the batch multiplier and
  any long-context rates. Before, it left out most of what was needed to get the same totals
  (`src/lib/engine/estimate-csv.ts`).
- **A shared link says which models it could not show.** A model retired or renamed since the link was made used to
  disappear without a word. A renamed one now opens as its new self; the others are named above the calculator.
- **The caching slider says how much of a chat can really be reused.** The default six-turn chat can reuse about 71%
  from its own history; past that the page warns that costs are too low unless many conversations share a cached
  system prompt.
- **Pasting a large table, a DNA sequence or long Chinese text no longer freezes the page.** Counting took time
  that grew with the square of the longest unbroken run, up to a minute. The count now runs in the background with
  our own merge loop (`src/lib/tokenize/bpe.ts`), gives the same numbers as the published tokenizer, and falls back
  to the labeled estimate if it takes longer than two seconds. Text containing `<|endoftext|>` is counted, not refused.
- **A tokenizer that failed to download is tried again** on the next count, instead of leaving estimates until reload.
- **Newer Claude models get their own token estimate.** Anthropic says Claude 4.7 and later produce about 30% more
  tokens for the same text; the estimate used one ratio for every Claude model and ran low for the newer ones. The
  new ratio (2.8 characters per token, from 3.6) comes from Anthropic's statement, not from our own measurement.
- **Less to download.** Each OpenAI vocabulary is its own file, so a paste fetches only the one it needs, and the
  Learn page's sample no longer fetches one at all until you edit it.
- **A yearly figure is now the next 12 months, not this month times twelve.** A promotional price is counted only until
  it ends and the standard price after it, everywhere a year is shown: the calculator, the generated pages, the MCP
  server, the VS Code extension and the app. A model that is cheapest only because of a promotion is marked "cheapest
  today", with the model that costs less over the year named beside it.
- **Every promotional price carries its end date and the price after it.** The regular price takes over by itself: at
  midnight UTC in the calculator, and with that morning's price update on the generated pages. A retired model whose
  promotion had ended would have stopped that update from publishing on January 1; it no longer can.
- **"No batch discount" is said only when the vendor says so.** A missing rate now reads "we have no batch rate on file".
  Published batch discounts were added for Gemini, Grok, Mistral, Amazon Nova, Kimi and older GPT models.
- **Grok 4.7 prompts of 200,000 tokens or more are billed at xAI's long-prompt rates** ($4 in, $12 out). They were
  estimated at the short-prompt rates, half of what xAI charges.
- **Typing 5000 in the calculator gives 5000.** Clearing "Monthly active users" used to refill the box with 1, so
  5000 became 15000 and cost per user and margin were wrong with nothing to say so. The box can now be empty while
  you type, and says what it used if an amount is missing, unreadable or past its limit (`src/components/NumberBox.tsx`).
- **Every slider has a box to type an exact amount in**, up to the limits shared links already had: 200,000 tokens,
  200 turns and 100 million conversations a day. The sliders stop at 50,000 conversations and 30 turns. Sliders also
  say their real amounts to screen readers ("60 percent", not "0.6").
- **Things visitors clicked for nothing now do something** (Clarity recordings, week of 2026-12-20). The logo links
  home on every page, and opens the Estimate view in place inside the calculator. Model names in the Compare table
  open the model's price page. The free-tier verdict is plain words with a dot, no longer a pill that looks like a
  button.
- **A click made while a page is still loading is no longer lost.** The header is on screen before the code behind it
  has arrived, longest on the home page, which waits for the price list. The last button clicked in that gap is now
  carried out as soon as the page is live (`src/lib/early-clicks.ts`).
- **Links in the calculator are readable in dark mode chosen by hand.** Links with no style of their own, such as
  Compare's sources, took the browser's blue, which follows the computer's setting and not the site's switch.
- **The header no longer covers a third of a phone's screen.** On phones it scrolls away with the page, its controls
  fit on the logo's row, and search is an icon instead of "Ctrl K".
- **Free-tier pages offer a next step beside the answer:** the free LLM API comparison and the provider's prices.

### Added

- **Price changes in the API:** `/v1/changes?since=2026-12-01` and `/v1/models/{id}/history`. Flat price rows also carry
  `source`, `needsReview`, `lastChanged` and `hasLongContextRates`, and every error has a fixed `code`.
- **[promptspend.dev/status](https://promptspend.dev/status)** says whether each service is working right now, and the
  developer page has curl, JavaScript and Python examples, every field, every error, and what will not change.
- **`/.well-known/security.txt` on both domains** says where to report a vulnerability.

- **The newest models are listed on the home page and on `/models/`.** Each links to its price page and its main
  comparison from the day it is added, chosen from the page ledger (`src/lib/seo/newest-models.ts`): new flagships
  first, two models from one provider at most, featured comparisons preferred. Nothing is picked by hand.
- **A Claude token cost calculator, `/claude-token-cost-calculator/`.** One Claude request priced from its fresh
  input, cache write, cache read and output tokens, at standard or batch rates, on every Claude model, with a
  pasted-text token estimate. Rates come from the catalog; a rate the catalog lacks gives no total rather than a
  guess. The home page links to it and to the token counter, and its title and heading now lead with "AI token cost
  calculator".
- **`/free-tiers/` is now a free LLM API comparison.** It answers in the words people search for: ongoing free
  tiers first, then one-time credits, unclear and none, each table with what is free, the limits, whether a card is
  needed, the provider's own page and the day its wording was last checked. A limit nobody publishes is labeled "Not
  published". `data/free-tiers.json` gains an optional `limits` summary with the facts it rests on. The home page has
  a "Free tools and price lists" section, and provider pages, the token counter and two articles link to it.
- **The iOS and Android apps have the Video section** (Video phase 2, PR 7). Video is now a real segment of the
  Text · Images · Video switcher. The Video screen lists every video model priced per second, cheapest at 720p
  first (models with a 720p price before those without, as on the website), with its provider and flag, the 720p
  price with sound and silent, the "from" price and the resolutions it is priced at; each model's page shows the
  resolution × sound price grid, what an 8-second clip costs at each, any introductory offer, the review flag, the
  vendor's page and the day it was checked, and the working behind each calculated figure; the estimator prices
  clips a month × seconds × resolution × sound × input video on up to four models, opening on the website's default
  (100 clips of 8 seconds at 720p with sound) and the same four flagships. Retired and edit-only models are listed
  but left out of the estimator. The app loads `data/video.json` on its own, with the same one-day cache and
  fail-closed rule as the other catalogs, and all prices and sums come from the shared
  `packages/core/src/video/estimate.ts`. No video price can reach a text or image screen, and the Video files never
  read the text or image catalog (`apps/mobile/src/lib/__tests__/videoNoMixing-test.ts`). JavaScript only: it ships
  as an over-the-air update, with no native change.
- **The iOS and Android apps have the Images section** (Images phase 1, PR 6/6). A Text · Images · Video ("soon")
  switcher, as on the website, sits under the header of the text screens and the new Images screen. Images lists
  every image model cheapest at 1K first, with its provider and flag, the 1K standard price and the "from" price;
  each model's page shows every size and quality, the vendor's page and the day it was checked, and the arithmetic
  behind each calculated price; the estimator prices images a month × size × quality × input images on up to four
  models. The app loads `data/images.json` on its own, with the same one-day cache and fail-closed rule as the text
  catalog, and all prices and sums come from the shared `packages/core/src/images/estimate.ts`. No image model can
  reach a text screen, picker or comparison (`apps/mobile/src/lib/__tests__/imageNoMixing-test.ts`).
- **OpenAI's Specialized models are listed, each labeled with its group** (owner decision 2026-12-17). The 15
  healthcare, legal, life sciences (GPT-Rosalind) and cybersecurity (Daybreak) models on OpenAI's pricing page are in
  the catalog with a colored badge per group, a "Show specialized models" switch on Estimate and Compare (search
  always finds them), and their own model pages with a one-line note, who can use them and a link to OpenAI's
  pricing. They are never offered as a cheaper swap for a general-purpose model, or the other way round (site, MCP
  server, VS Code extension), and stay off the value map, the "cheapest" headlines and the comparison pages. Limits
  are never left blank: a healthcare or legal configuration shows the limits of the model it is based on, and a
  model OpenAI has not published limits for shows a marked estimate, each saying where the figure came from. The
  API, the CSV and the MCP server return `specialty`, `basedOn` and `access`; the daily sync labels a new
  specialized OpenAI model the morning it appears and flags it once for review.
- **Social proof under the homepage hero, and a questions page** (owner decision 2026-12-07, after an outside
  audit marked the site down for having neither). A "Works with" row links each tool PromptSpend plugs into to its
  install page, and the MCP server's npm and the extension's Open VSX download totals are shown with a link to each
  registry, the date they were counted and a note that they include automated installs. The morning sync refreshes
  them (`scripts/sync-adoption.ts`); a registry that cannot be read keeps its last figure and date. The new `/faq/`
  page answers how the estimate treats caching, batch discounts, reasoning tokens, long prompts and pasted text,
  with FAQPage markup, and is linked from both footers.

### Changed

- **Meta descriptions stay within 160 characters, and a model page's no longer carries the check date.** Ahrefs
  (2026-12-28) reported 21 that ran to 165, nearly all video pages; they are now reworded to fit rather than cut
  off, and `check:seo` enforces 160. The check date moved about 185 model descriptions every morning while the
  page's `dateModified` rightly stayed put. The date is still on the page, beside its source.
- **App 0.2.6 goes to the App Store and Google Play** (owner decision 2026-12-26) so new installs never contain
  Microsoft Clarity or its message; phones on 0.2.5 already had both removed over the air the same day. The native
  Clarity package is gone from the build. Google Analytics and the Facebook SDK are unchanged.
- **The iOS and Android apps no longer use Microsoft Clarity** (owner decision 2026-12-26). The one-time "PromptSpend
  records how its screens are used" message is gone and nothing is recorded. Google Analytics and the Facebook SDK are
  unchanged, and so is Clarity on the website. It ships as an over-the-air update to 0.2.5; the Clarity package leaves
  the app itself with the next store build.
- **App 0.2.5 goes to the App Store and Google Play** (owner decision 2026-12-20) carrying the Images and Video
  sections. Phones on 0.2.4 cannot receive them over the air, because the expo-doctor drift update of 2026-12-18
  (`3f948f2`) changed native packages (react-native 0.88.2, react-native-screens 4.31, expo 58.1.4, expo-router
  58.1) after the 0.2.4 store builds. Store release notes rewritten for the two new sections.
- **VS Code extension 0.1.12** (Marketplace and Open VSX, 2026-12-19) recognizes model names from the labs listed
  since 0.1.11 (ByteDance, Sakana AI, StepFun, Subquadratic, Tencent, Upstage and Writer) and never offers one of
  OpenAI's Specialized models as a cheaper swap for a general-purpose model, or the other way round.
- **Models are listed from the vendor's own pricing page, not only from the price feed** (owner decision 2026-12-03).
  A model the feed does not carry is added the day its vendor page can be read, and the daily vendor-page check
  confirms or flags its price every morning. 21 models arrive this way, with six new companies: Subquadratic
  (SubQ Savant), Sakana AI, StepFun, Tencent (Hy), Writer and Upstage. Faster versions sold under their own model
  name (Kimi K3.1 Pro Highspeed, MiMo V2.6 Pro Ultraspeed) are now listed as models of their own. A launch price
  with no published end date is recorded beside the list price so the daily check can confirm both.
- **The iOS and Android apps tell people about screen recordings before they start** (app 0.2.4, owner decision
  2026-12-12). Microsoft Clarity and the Facebook SDK stay. On first launch after onboarding, before Apple's
  tracking prompt, a one-time notice says the app records how its screens are used with Clarity, with every word,
  number and image hidden, and offers "Turn off", which switches all usage statistics off. Clarity does not start
  until the notice is answered (App Review Guideline 2.5.14); turning statistics on in Data & Alerts counts as
  seeing it. The release also carries the Japan and South Korea country names and the dependency updates merged
  since 0.2.3.
- **The iOS and Android apps name Grok Build, the new name of the Cursor code editor** (app 0.2.3, 2026-12-02).
  The release also carries the Expo SDK 58 patch updates merged since 0.2.2.
- **The iOS and Android apps add Microsoft Clarity and the Facebook SDK** (app 0.2.2, owner decision 2026-11-29).
  Clarity records how screens are used with every piece of text and image hidden (Strict masking), paused on
  price-alert management. The Facebook SDK reports installs and app opens, and a price-alert sign-up as an ad
  conversion with no details, with the advertising ID; on iPhone it sends Meta nothing until Allow on Apple's
  tracking prompt. Both follow the "Share usage statistics" switch.
- **A sent price-alert sign-up counts as an ad conversion** (owner decision 2026-11-29): Meta `Lead` and the
  LinkedIn conversion "PromptSpend price alert sign-up", event names only, never the email address.
- **The website loads the Meta Pixel and the LinkedIn Insight Tag** (owner decision 2026-11-29), page views from our code (LinkedIn's tag adds button and link clicks),
  so PromptSpend can show ads on Facebook, Instagram and LinkedIn to past visitors. Never pasted text or an alert
  key. The privacy policy lists what they send and the cookies they set.
- **The iOS and Android apps send the advertising identifier** (app 0.2.1, owner decision 2026-11-29). Usage
  statistics now carry the IDFA or Android advertising ID with Google's ad signals on. On iPhone the app asks
  Apple's "Allow tracking?" question once and uses the identifier only after Allow. The in-app switch still
  turns statistics off. The privacy page, store listing, website app page and store forms say so.
- **The website records sessions with Microsoft Clarity, and its analytics have no off switch** (owner
  decision 2026-11-29). Every promptspend.com page now loads Microsoft Clarity for session recordings and
  heatmaps, with every text input masked and each box that can hold pasted text marked so Clarity never
  records it. The privacy page's on/off control and the footer's _Your privacy choices_ link are gone, an
  earlier _Turn off_ is ignored, and Global Privacy Control no longer stops Google Analytics or Ahrefs Web
  Analytics. Pages carrying an alert link's private key still skip Ahrefs and Clarity. The privacy policy,
  support page, README and security policy say so.
- **The footer shows a Buildlist badge** (2026-12-28), after Serverdex's, on every page. Buildlist
  publishes its free listing once it finds this badge on the site; the badge is a saved copy served from
  this site, so visitors never contact Buildlist.
- **The footer shows PromptSpend's SiftFox badge** (2026-12-19), after AI-Powered's, on every page.
  SiftFox turns its listing's link to promptspend.com dofollow for free once it finds this badge on the
  site; the badge is a saved copy served from this site, so visitors never contact SiftFox.
- **The footer shows PromptSpend's Makerora badge** (2026-12-06), after PeerPush's, on every page.
  Makerora approves its free listing once it finds this badge on the site; the badge is a saved copy served
  from this site, so visitors never contact Makerora and the privacy promises are unchanged.
- **The footer shows PromptSpend's MCP Market grade** (2026-11-28), after mcpservers.org's badge, on
  every page. MCP Market scans MCP servers for safety and graded PromptSpend A (93/100); the badge is a
  saved copy served from this site, so visitors never contact MCP Market and the privacy promises are
  unchanged.
- **The footer shows PromptSpend's PeerPush badge again** (2026-11-27), after Product Hunt's and before
  mcpservers.org's, on every page. PeerPush lists PromptSpend as trending; the badge is a saved copy served
  from this site, so visitors never contact PeerPush and the privacy promises are unchanged.
- **The PeerPush badge is readable now** (2026-11-27). PeerPush's own picture shrank to faint, tiny
  type in the footer, so it is redrawn at the Product Hunt card's size with their fire logo and larger,
  darker wording ("PeerPush Award · Trending Now").
- **The footer's Sell With Boost and Fazier badges now link to PromptSpend's own pages there** (2026-11-07),
  not to those sites' home pages.
- **The footer shows the MCP server's live status on mcptry, without visitors contacting mcptry.** The
  developer hub (promptspend.dev) fetches the badge and re-serves it at `/status/mcptry.svg`, reusing it for five
  minutes; it shows a grey "unavailable" badge if mcptry is down or sends anything but a small plain SVG. The
  privacy page and security policy say so, and `img-src` admits promptspend.dev (our own), not mcptry.com.
- **The footer shows the MCP server's live status on Wellknown** (owner-approved 2026-11-02). The badge
  loads from wellknown.network with no referrer, the second image (after LaunchNest's) that is not
  self-hosted; the privacy page says so. Uneed and PeerPush badges are gone, and the row fits on one
  line from a 1080px-wide window up.
- **The price data now asks for credit** (2026-10-30). The price history files and the pricing API's answers are
  released under CC BY 4.0: anyone may use them, including commercially, as long as they credit PromptSpend.
  Copies released before today, including the archived Zenodo version and the Hugging Face copy, stay public
  domain (CC0). The catalog and the code stay MIT.
- **Every page has its own share image** (2026-10-30). Model, comparison and provider pages each show their own
  1200x630 card with that page's prices or monthly bills when the link is shared, instead of one card for the
  whole site. Model, comparison and provider pages now call themselves a website, not an article.
- **Faster first paint.** The site preloads two fonts instead of five; the code font falls back to a matched
  local face, so nothing shifts.
- **Accessibility sweep.** The dark theme's ticker colors now meet contrast rules, and article code blocks can
  be scrolled from the keyboard. An automatic check covers one page of every type in both themes.
- **Google Analytics is told what kind of page was viewed** (`page_type`, a fixed label such as "comparison").
  The privacy page lists it. A new browser test types a unique string into every text box and proves it never
  leaves the device.

- **Google signals now reach Google from every country** (2026-10-30). The page security policy listed only six
  Google addresses, so a visitor whose Google is a country version (google.de, google.co.uk...) had their
  signals report blocked, and the regional measurement hosts, user-provided data and ad-click hosts were
  missing too. The policy now admits the hosts Google's CSP guide lists, with `www.google.<country>` named for
  all 186 of Google's country domains and never `*.google.com`.
- **Europe, the UK and Switzerland are counted in full** (owner decision 2026-10-30, the same day). The regional
  consent default added in #347 is removed: Google Analytics now loads, sets its cookies and runs its advertising
  features the same way in every region, without asking first. The privacy page says so. The footer's _Your
  privacy choices_ link, the off switch and Global Privacy Control still work everywhere.
- **No more Google Analytics pop-up** (owner decision 2026-10-30). The notice at the foot of every page is
  gone. Every footer now has a _Your privacy choices_ link to the on/off control on the privacy page; that
  control and Global Privacy Control are how a visitor turns Google Analytics off. Earlier _Turn off_ answers
  still hold. (A regional consent default for Europe, added that morning, was removed the same day; see
  above.)
- **Google Analytics counts three key events.** A click on an App Store or Google Play button (and which
  store), a click on Copy beside the MCP, API or VS Code command (and which), and a model added to the
  comparison (and which model). Each carries only a fixed label or a catalog model id, and nothing is sent
  unless Google Analytics is already running on the page. The privacy page lists them.
- **Google Analytics now runs with every feature on** (owner decision 2026-10-29). Google receives the full
  page address, scenario and campaign tags included, so it can tell which post or email sent a visitor;
  Google's automatic tracking (address changes, site search, form starts, scrolls, outbound clicks) is on;
  Google signals and ad personalization are on, so visits can feed Google's demographic reports and
  advertising; visit data is kept 14 months. Only the private key in a price-alert link is removed before
  anything is sent, and pasted text still never leaves the device. The privacy page says so.
- **Google Analytics is back on promptspend.com** (superseded by the entries above), reporting to a new property owned by Crestwood Holdings
  (Measurement ID `G-P27XJ53BH9`; its cookie is now `_ga_P27XJ53BH9`). It works exactly as it did before the
  pause: a notice with a _Turn off_ button, nothing after `?` or `#` sent, nothing typed or pasted sent, off
  under Global Privacy Control. The new account keeps visit data for two months, shares nothing with other
  Google products, and has Google signals and ad personalization off. The privacy page says so again.

### Added

- **A one-command website audit** (`tools/site-audit/`): a polite, read-only check of any live site that writes
  a scorecard. Also a quarterly price-report tally (`scripts/quarterly-report-tally.ts`) for the January "State
  of LLM Pricing" edition.
- **A tally script for the monthly Price Movement Report** (`npx tsx scripts/monthly-report-tally.ts 2026-10`).
  It counts one whole month of the pricing changelog by kind, lists every rate move by size, and sets the
  month beside the one before. It says plainly when the month is not finished. The August report counted four
  days short because the tally was done by hand; this reproduces both published reports exactly.
- **Readable text and links on the home page for visitors and crawlers without JavaScript.** The page used to
  say 36 words and link nowhere in its plain HTML. It now has a heading, a description and links to every
  main section, inside the existing no-JavaScript block, so nothing changes on screen when scripts run.
  `check:seo` fails if they go missing. The same release adds `docs/SEO_PROGRAM.md`: the search baseline
  read on 2026-10-29, the 90-day plan written before the results, and a dated change log.
- **A token counter at `/token-counter/`.** Paste text and see its token count for any model in the
  catalog, what it would cost as input, how much of the context window it fills, and the same text on every
  model in a table. OpenAI-family models use the real tokenizer, so those counts are exact for the text;
  every other family is a labeled estimate. It counts in the browser: a browser test fails if the text is
  ever sent anywhere, stored, or put in the address. The page, with its explanation and Q&A, is complete
  without scripts; the counting is the script. Linked from every footer, `llms.txt` and the sitemap.
- **A price changes page at `/changes/`.** Every recorded change in one place, newest first: what vendors
  changed (with the size of each move), what PromptSpend corrected (labeled apart, so repricing is never
  overstated), and which models were added or removed, each day linked to the model pages. It is the page
  form of the Atom feed, which now links each entry to its own day on the page instead of to a file on
  GitHub, and it is linked from every footer, the models page, `llms.txt` and the sitemap. The first day of
  tracking is shown as the starting catalog rather than as models added. Complete without scripts.
- **Common questions on model, provider, comparison and free-tier pages.** Each page answers the
  questions people arrive with (what it costs, what it costs to run for a month, whether anything is
  cheaper, how large the context window is, whether the price has changed, where the numbers come from,
  and for a free tier whether a card is needed and whether free use trains the vendor's models). The
  answers are assembled from the page's own data, so they cannot disagree with its figures, and the same
  sentences are carried in FAQPage markup. `npm run check:seo` now fails if any question or answer in the
  markup is not visible on the page. Google shows FAQ rich results only for a few authoritative sites, so
  none is promised; the markup is accurate either way.
- **Crawl and site-structure fixes for search engines.** `sitemap.xml` is now an index over six smaller files,
  one per kind of page, so Search Console shows how each kind is being indexed. Every comparison links to
  up to six related comparisons (three per side); a `/writing/` page lists every article (the three
  articles had no link from anywhere); a `/data/` page describes the free data files with their licenses and
  the archived DOI, with schema.org Dataset markup; a branded `404.html` replaces GitHub's bare page; the
  footer links Writing and Open data on every page. `robots.txt` asks crawlers to skip the calculator's
  `?m=` scenario links. The home page gains Organization and WebSite structured data, and a real
  `favicon.ico` and `favicon.svg` replace an inline icon. `check:seo` now fails on an orphaned page, a
  sitemap that lists a query-string address, a missing 404 or favicon, and a `robots.txt` without the
  scenario rule.
- **Price history on every model page, and the latest price changes on the models index.** A model whose
  input or output rate has ever moved gets a staircase chart (each line holds its value until the next
  change, and the axis starts at zero) with a table of every recorded change; a model that has not moved
  says so in a sentence and draws nothing. A vendor repricing and a correction (PromptSpend reading a
  better page) are labeled apart, and rates PromptSpend merely began recording are never shown as
  changes. The models index lists the ten latest vendor repricings. Both are plain HTML and SVG that read
  completely without scripts, and both come from the same history as the CSV dataset and the feed.
- **A daily shut-down check.** `check:shutdowns` reads OpenAI's, Anthropic's, Google's, Cohere's and Mistral's deprecation pages
  each morning before the sync, and the sync flags any live model past its vendor's shutdown date. A
  price check cannot see this, because pricing tables keep listing retired models. Its first run found
  Gemini 3.1 Flash Lite Preview, shut down by Google on 2026-05-25, which is archived in this change. It
  also lists shutdowns still to come, among them GPT-5, 5 Mini, 5 Nano, 5 Pro, o3 and o3-pro on
  2026-12-11.
- **Fifteen first-party models the capture rules had missed.** A comparison with another tracker's model
  list found models the price feed already carried under their makers' own keys but no rule matched:
  OpenAI's GPT-5, 5.2, 5.4 and 5.5 Pro tiers, o1-pro and o3-pro, Mistral's Codestral, Kimi K3.1 Pro and
  K2.7 Code, Qwen 3.8 Flash, Cohere Command R and R+, and Amazon Nova Micro, Lite and Pro. The sync now
  also accepts the feed's `responses` mode, which is how it files the models OpenAI serves only through the
  Responses API; they are billed per token like any chat model. Each arrives flagged for review.
- **A weekly coverage-gap check** (`watch-coverage-gaps.yml`): it compares the catalog with Model Price
  Watch's public model list and opens one issue for models the feed carries on their maker's own platform
  that no capture rule takes. Names only are used; prices come from the feed. Deliberate omissions live in
  `data/coverage-ignore.json`.
- **`@promptspend/mcp` 0.1.11** carries the one-hour cache-write rate into `get_price` for the installed server
  (`cache_write_1h_per_million_usd`), as the hosted one has since #312. No tool or manifest change.
- **One-hour cache writes, beside the five-minute rate.** `pricing.cacheWrite1h` records the one-hour
  lifetime where a vendor sells one: all eight Claude models with a cache-write rate ($2 to $20) and Kimi
  K3 and K3.1 Pro, read from Anthropic's and Kimi's own pricing pages. Model pages label both rows, the API
  adds a `cacheWrite1h` column (appended to the CSV), and `get_price` returns it. Estimates keep using the
  default five-minute rate.
- **The MCP footprint budget is 1,200 tokens**, up from 900, so the next tool option does not have to come
  out of wording that prevents misuse. The measured footprint is unchanged at ~897.
- **Past prices: `get_price` takes `as_of`** (`@promptspend/mcp` 0.1.10, npm and hosted). It returns the
  rate PromptSpend published on that UTC day, from the price history the site build now publishes at
  `/data/price-history.json` and `.csv` (the same replay of every committed catalog as the CC0 dataset).
  A day before a model was tracked is answered "not tracked", never with the first rate seen, and any
  later correction travels with the figure. The CI build and browser jobs check out full history for
  it, and the build refuses a shallow clone.
- **Measured usage: `estimate_cost` takes `usage`** (input, output, cache_read and cache_write
  totals), billed straight at today's rates. A missing cache rate is billed at the full input rate and
  said so; a long-context model is flagged because totals cannot show which requests crossed the tier.
  The two additions take the MCP footprint from ~823 to ~897 tokens, inside the 900 budget.
- **The feed labels corrections apart from repricing.** `/feed.xml` is now built from the price
  history instead of the changelog, whose "Price" lines included rates merely starting to be recorded.
  Each day lists price changes (the vendor's rate moved), corrections (PromptSpend had misread a page)
  and models added or removed; coverage-only days are left out.
- **A GitHub Action, `github-action/`**: fails a build when a model the project calls changes price or
  is retired, against a committed `promptspend.lock.json`. Scans quoted model ids or takes a list; no
  dependencies, no key.
- **An Agent Skill, `skills/promptspend/`**: the same three tools as calls to the hosted server, for
  people who would rather not load MCP tool definitions on every turn.
- **A hosted MCP server at `https://promptspend.dev/mcp`** (`@promptspend/mcp` 0.1.9 in the MCP Registry).
  The same three tools with nothing to install: add the URL as a custom connector in Claude.ai or
  ChatGPT, or `claude mcp add --transport http`. Streamable HTTP, stateless, no key; the manifest and
  tool code are imported from `mcp/src`, so the hosted and npm servers cannot give different answers.
  The registry entry now lists it under `remotes`, which is what directories such as Glama index as a
  connector.
- **A price-change feed at `/feed.xml`** (Atom). New models, price changes, corrections and provider
  changes, one entry per day, filtered from the changelog the daily sync writes; provenance and
  metadata bookkeeping are left out. Every generated page and the calculator advertise it.

- **Google Analytics 4 on the website, with cookies** (owner decision 2026-10-06; superseded by the Changed entries above). Every page of
  promptspend.com loads it and shows a small notice that says so, links to the privacy policy and offers
  _Turn off_; the privacy page has an on/off control. It is sent the page's origin and path only, never the
  query string or `#fragment` (where scenarios and alert tokens live), and nothing anyone types, pastes or
  enters in a form; GA's automatic page view, Google signals and ad personalization are off, and it does not
  load when the browser sends Global Privacy Control. One line, `ANALYTICS_REQUIRES_CONSENT` in
  `src/lib/analytics/config.ts`, switches it to loading only after _Accept_. The Content Security Policy on
  the calculator, the Receipt page and the generated pages admits `www.googletagmanager.com` and the three
  Google Analytics collection hosts by name, and `check:csp`, `render.test.ts` and the browser privacy tests
  pin them. The Cloudflare counter stays. Not in the apps, the VS Code extension, the MCP server or the API.
- **Free-tier pages.** `/free-tiers/` compares whether each of the 16 providers lets a new account start
  without paying, and `/providers/<slug>/free/` answers it per provider, quoting the vendor's own pages
  with a link and read date on every fact. A daily check re-reads every source and marks a quote that has
  disappeared as under review. See `docs/FREE_TIERS.md`.
- **Cloudflare Web Analytics on the website** (owner-approved 2026-10-05): a cookieless beacon, injected
  at the edge, reporting page views to the site's own `/cdn-cgi/rum`. Not in the apps, the extension or
  the API.
- **The LaunchNest listing badge loads from launchnest.io** (owner-approved 2026-10-05), with no
  referrer; its verifier refuses a local copy.

- **Project automation** (`docs/AUTOMATION.md`): hooks that format every edited file and refuse hand edits to
  generated data; a `/ship` command for the whole release chain; two read-only reviewers (source facts,
  privacy claims); `check:test-badge -- --fix`, which rewrites stale test counts; and a workflow that
  deploys the API and alerts Workers when their code changes.

### Changed

- **The mobile app moves to Expo SDK 58 (React Native 0.88), as app version 0.2.0.** SDK 58 is built for
  iOS 27 (it adopts Apple's scene-based app life cycle), and `expo-router` 58 no longer depends on
  `query-string`, which clears the last runtime audit finding (`decode-uri-component`, moderate,
  GHSA-vcc3-ghjq-m6fr). The audit now shows no moderate findings; the three high ones are still the
  accepted `zod` copy inside the Expo command-line tool, and a search of the exported bundles confirms it
  is not shipped. Code changes were type-only (React Native's stricter 0.88 ref types), the tab layout
  anchor (`unstable_settings.anchor`), and one scroll-measurement call in the guided tour. A native SDK
  change cannot travel over the air, so this ships only as a new store release, and the version bump keeps
  the update server from ever sending it to 0.1.x phones. Dependabot now also ignores `jest` and
  `@types/jest`, which the SDK pins. See `docs/MOBILE_OTA_UPDATES.md` and `apps/mobile/SECURITY.md`.
- **Google Analytics is paused** (owner decision 2026-10-29; superseded the same day, see "Google Analytics is back on" above). It had run on promptspend.com since 2026-10-24, but no Google Analytics account existed to receive the data, so visitors were told about a count nobody could read. One switch, `GOOGLE_ANALYTICS_ENABLED` in `src/lib/analytics/config.ts`, is now `false`: nothing from Google loads, no notice shows, the privacy page, README, SECURITY.md and ARCHITECTURE.md say the website does not use it, the page policies on the calculator, the Receipt page and the generated pages name none of Google's hosts, and a visitor's old `_ga` cookies are cleared on their next visit. The code and its tests stay (the running-state tests are skipped and paused-state tests run instead), so turning it back on is a new property, a new Measurement ID, the switch, and the wording rewritten first. The Cloudflare counter is unchanged.
- **Clearer MCP tool descriptions** (`@promptspend/mcp` 0.1.8). `find_cheaper`'s five workload settings
  now state their defaults, `get_price` says its unit (USD per million tokens) and that it suggests close
  matches for an unknown model, and all three tools carry read-only annotations. Prompted by Glama's
  tool-quality review (find_cheaper 3.3/5, get_price 3.7/5). The cost is honest and published: the
  per-turn footprint rises from ~700 to ~823 tokens, still inside the 900 budget.

- **"No cookies" is withdrawn.** The footer, the README, the social card (redrawn, cache key `b75d1de1`),
  the Provenance panel and the promo video's chips now say "no accounts, no ads"; the privacy policy,
  `SECURITY.md` and the architecture docs describe Google Analytics, its cookies and how to turn it off.
- **The privacy wording now matches what the site does.** The apps page no longer says "no tracking" of a
  page that carries the analytics beacon (it now says the apps have none). The API, the MCP server and the
  Data view no longer say "no logging of who calls it": the API keeps Cloudflare's request logs for
  debugging. Alert emails and the docs no longer say "no third parties", since Cloudflare hosts the alert
  database and sends the mail. The security and architecture docs list every remote origin the pages load,
  and the browser-storage description lists all five interface keys.

- **The iPhone and Android apps are live, and the site says so.** The "coming to iPhone and Android"
  banner now announces both apps with the official App Store and Google Play badges and, on a computer, a QR
  code per store. A permanent page at `/app/` holds both, and is linked from the header, the footer of every
  page, the home page's "Beyond the browser" list and a new "On your phone" card on Data & Alerts, so a
  dismissed banner never hides the apps. Safari on iPhone shows its App Store banner; `llms.txt` lists both.
- **The one-message launch list is closed.** Its form is gone, `/v1/launch/subscribe` answers 410 with the
  store links, and the list was emptied as the privacy policy promised. It held only a test signup, so no
  announcement was sent.

- **Native conversation Receipt.** iOS and Android share the website's versioned audit instructions and
  JSON parser, with local import, editable review, image/text sharing, Search, Guide, and FAQ entry points.
  The existing hypothetical scenario artifact is now named Estimate Receipt.
- **Mobile pricing evidence parity.** Introductory rates and expiration context appear in selectors,
  catalog exploration, watchlists, the ticker, CSV, and Estimate Receipts. Home and Data expose catalog
  provenance counts; Learn links to the August price movement report.

- **PromptSpend Receipt at `/receipt/`.** The new product route gives people one fully visible, temporary
  instruction object to paste after an AI conversation. It asks for a request-by-request visible-workload
  estimate, requires current PromptSpend API evidence, preserves unknown model and hidden-usage states, and
  compares lower-cost candidates without claiming equal quality.
- **A public Receipt contract.** `/receipt/instructions.txt` and `/receipt/spec.json` are generated from the
  same source as the visible page and clipboard value. A build check fails if any representation drifts or
  introduces authority-escalation language.
- **Observed-session cost arithmetic.** The shared core can now price already-observed request totals without
  double-counting accumulated history, while keeping cache reads, cache writes, hidden reasoning,
  promotional windows, and long-context tiers explicit.

### Fixed

- **The daily vendor-page check reads Kimi's prices again** (2026-12-03). Kimi's docs site offers a plain-text
  copy of its pricing page whose tables are empty frames, filled in only in the browser, so every Kimi model came
  back "not priced on the page" from 2026-11-30. A copy with empty tables is now set aside and the page is rendered
  instead. The same morning's check also showed four models no longer priced because their vendors withdrew them
  (Gemini 2.5 Pro and 2.5 Flash, Grok Build 0.1, Codestral 25.08); they are archived with the vendors' notices.
- **The daily shut-down check reads OpenAI's and Google's deprecation pages again** (2026-12-03). OpenAI renamed
  its model column "Affected model" and turned its dates bold, and Google moved its page to AI Studio, where the
  tables are written in Markdoc; both had been reporting "no dated rows found". Both now read (189 and 55 dated
  models), and the two Qwen rows that sat on Alibaba's all-models page, now too large to read, are checked against
  each model's own page instead.
- **The MCP server now starts on macOS and Linux** (`@promptspend/mcp` 0.1.7). Since 0.1.0 it exited
  silently whenever it was launched through the installed `promptspend-mcp` command, which npm makes a
  symlink everywhere but Windows: the entry-point guard compared file names, and the link's name is not
  the file's. Found by Glama's container test. The startup check now also launches the build through a
  symlink, and CI (Linux) fails without the fix.

## [0.7.0] — 2026-08-30

Everything below landed after `v0.6.0` was tagged at `fd54a49`. A minor rather
than a patch release: the mobile foundation, country filters, cost receipts,
scenario intelligence, the launch notify list and private pasted-prompt
estimation are all new capability, not repairs.

This is also the first release the project can be **cited** by. `CITATION.cff`
and `.zenodo.json` mean the tag is archived and given a DOI, so a cost estimate
published elsewhere can point at the exact version of the engine and the price
catalog it relied on.

### Added

- **`CITATION.cff` and `.zenodo.json`.** The project can now be cited. GitHub
  renders a "Cite this repository" button from the first; the second tells
  Zenodo how to describe each release it archives, so releases receive a DOI
  attributed to an ORCID iD rather than to a bare GitHub username. The pricing
  catalog is deposited separately as a dated dataset, so that published cost
  estimates can cite the price basis they actually relied on.

### Fixed

- **The results panel announced a price change no vendor had made.** The chip
  read `PRICES CHANGED 2026-08-06`, driven by two xAI rows whose
  `provenance.lastChanged` had been stamped that morning. Neither vendor had
  repriced anything. Commit `fab7d9b` moved x.ai's source from
  `docs.x.ai/docs/models` to its real pricing page, which backfilled a
  long-context tier both models had always offered and restated `grok-4.5`'s
  cached-input rate from 0.5 to 0.3 — the 0.5 had been read off the wrong page.
  For `grok-4.3` not one number moved at all; a tier was added. `pricingChanged`
  called all of it a change, because it asked only whether the fields differed.
- **The diagnosis was already written down, and only the data had been
  repaired.** The previous round of this bug ended with the note that "all 43
  are a field going from absent to a value — a rate gaining coverage, not a
  vendor changing one", and then removed the bad dates without teaching the
  comparison the distinction. So the fix held exactly until the next source
  upgrade. `pricingChanged` now separates three events: a **move** (same source,
  different number) stamps; **coverage** (a field absent on one side) does not;
  a **correction** (a number that moves in the same run as `provenance.source`
  or `verifiedUrl`) does not, and is reported in `MergeResult.corrections` so a
  suppressed stamp is visible in the run log rather than silent. Suppressing
  corrections can hide a genuine same-day move; on a catalog whose whole claim
  is provenance, announcing a change nobody made costs more.
- **Coverage no longer reaches the changelog, the feed or the workflow as a
  price change.** Those lines render as **Coverage** rather than **Price**,
  `diffToFeedItems` skips them, and `hasPriceChange` excludes them, so a field
  we merely started tracking cannot set `price_changed=true` or open a
  price-change pull request. Subscriber alerts were never affected —
  `buildOutboundChanges` has always filtered to headline `input`/`output` — but
  it now reads from `priceMoves` rather than relying on that filter to catch it.
- **A newly discovered model no longer claims its price changed the day it
  arrived.** `mergeCatalog` stamped `lastChanged` with today whenever there was
  no previous row, which would have put `PRICES CHANGED <today>` on the panel
  the first time any vendor shipped a model. The published catalog had been
  hand-repaired to drop those dates but the generator was still writing them.
  A model with no prior rate now carries no date; `diff.added` records the
  arrival, which is the honest way to say it.
- **The two bad stamps are removed from the published catalog** and
  `pricesLastChanged` is back to `null`. The fingerprint is unchanged at
  `9f2808f9b7502781`, which is the proof no rate, source or verification date
  was touched in the repair — `catalogHash` deliberately excludes
  `lastChanged`. `docs/pricing-changelog.md` keeps the original entries and
  appends a correction rather than rewriting them.

### Changed

- **The freshness chip says whether anybody is still checking.** It was
  hard-coded to `--save` green and bound only to `pricesLastChanged`, so it
  could not express staleness at all: a dead pipeline and a quiet market looked
  identical, and both looked healthy. It now carries two clauses — how recently
  the sources were checked, and whether prices moved — with color driven by
  `Catalog.freshness()`: green within a day, `--info` at two days, `--warn`
  past the window `freshness.yml` tolerates or after a degraded run. The
  strongest evidence the project holds was previously only visible to a reader
  who navigated to the Data view.
- **Semantic text is never faded, only reweighted.** The chip's price clause
  shipped at `opacity: 0.72`, which composited `--save` to `#4a9c71` on
  `#e3f0e8` — 2.84:1, caught by axe at 320 and 390 after it was pushed. Every
  token in `tokens.css` is validated at 4.5:1 against the surfaces it lands on,
  and an alpha channel throws that guarantee away silently. `contrast.test.ts`
  now covers the chip's four states in both themes, so the check runs in
  `npm run verify` rather than waiting for the browser suite.
- **`unknown` is a state, not a fallback to healthy.** When the health manifest
  fails to load the chip goes outlined-grey and says so. A status light that
  reads "fine" when its own evidence is missing is the exact failure the
  freshness monitor exists to catch.
- **`--info` on `--info-soft` failed AA in dark, and had been failing for as
  long as `.note` has existed.** 4.32:1 against its own fill. The accent matrix
  in `contrast.test.ts` never covered it, because the status and money colors
  sit outside the accent system on purpose — so the one pairing the stylesheet
  actually uses for `.note b`, and now for the chip's aging state, was the one
  nothing checked. The dark token moves to `#4d93ce` (4.53:1), a change too
  small to see and enough to clear the floor. Found by the new chip cases, not
  by looking.
- **The chip is no longer a live region.** It carried `role="status"` while
  being present from first paint, which announced it for no reason and made
  `getByRole('status')` ambiguous for the guided tour. It now exposes a written
  sentence to screen readers through `.visually-hidden` and hides the shouted
  fragments, so "CHECKED TODAY · NO PRICE CHANGE RECORDED" is heard as
  "Sources checked today. No price change recorded."

- **"How to install each" lands on the panel rather than the top of the page.**
  It switched view and left the reader to find the thing they had just asked
  for. It now scrolls to _Use it where you work_ and moves focus there — a
  scroll alone leaves a keyboard user's focus on a link that is now off screen,
  so their next Tab continues from somewhere they cannot see. `scroll-margin-top`
  keeps the heading clear of the sticky header, whose height changes at two
  breakpoints, rather than JavaScript offset arithmetic. `prefers-reduced-motion`
  is honored in the JavaScript, as the guided tour already does, because no CSS
  rule reaches `scrollIntoView`.

- **The four hero figures are the largest thing in their column.** 1.6rem, then
  2.05rem, now 2.6rem. They are the strongest evidence on the page and were the
  quietest thing on it.

  A row of chips lived here briefly, naming what the engine models, to level this
  column against the taller aside beside it. That answered the wrong question: a
  column being shorter than its neighbor is not a problem, and filling it pushed
  the figures back into being one element among several. Removed — the numbers
  carry the space on their own, and the space did not need carrying.

- **The three cards in that panel have accented headings and a light rule above
  each.** Three columns of body text with nothing between them read as one
  paragraph that happened to wrap. The accent rather than a tinted chip behind
  the text: a background needs its own padding, which would leave each heading a
  few pixels off the body under it, and a misaligned heading reads as a bug
  rather than a highlight.

- **The landing hero's aside advertises all four surfaces instead of installing
  one.** It carried the MCP install command, which made it an advert for one of
  four things and a place to copy from for none of the others — and the box is
  the first thing a visitor sees who never opens another tab. It now names the
  MCP server, the extension, Open VSX and the API, each in a line, and links to
  Data & Alerts where every install route already lives together with a command,
  a link and the reason to pick it.

  The clipboard test moved with the command rather than being deleted. It asserts
  the same behavior on the panel that now owns it, because "the install command
  copy button writes to the clipboard" is still a claim worth holding — it needs
  a real browser, since `clipboard.writeText` requires transient user activation
  and refuses a programmatic click.

  The four hero figures went from 1.6rem to 2.05rem in the space that freed up.
  They are the strongest evidence on the page and were the quietest thing on it.

- **The freshness chip sits at the right edge of its panel head.** Eight pixels
  after "YOUR MODELS, SIDE BY SIDE", it read as a continuation of the title
  rather than a status. `margin-left: auto` rather than a media query: when the
  head wraps at a narrow width the chip drops to its own line and still sits
  right. Measured at 0px from the inner edge at 1280, 1024, 768, 390 and 320.

- **`check:test-badge` now holds the per-file table in docs/TESTING.md, which
  carried a note saying it was deliberately unchecked.** Twenty rows of
  hand-maintained numbers, described as "a map of where the depth is, not an
  inventory" that "drifts by one or two as tests are added".

  Adding two tests proved that framing wrong on the same day it was tested.
  Two rows went stale and every existing check still passed — the totals were
  corrected, the badge agreed with the sum, and two rows _inside the table that
  produces that sum_ were quietly wrong. That is the badge's own failure one
  level finer: a figure nobody recomputes, because recomputing it means running
  something.

  Three states now fail the build: a row whose figure has drifted, a row for a
  file that holds no tests, and a test file with no row at all. The last is what
  makes the table's implicit claim — that these are the whole package and they
  sum to the total — true by construction rather than by anyone adding them up.
  All three were driven to failure before the fix, and the per-file breakdown
  costs nothing: it is the same `vitest list --json`, counted by a different key.

- **The site now names every surface the catalog reaches, on every surface that
  should name them.** The extension shipped to two marketplaces and the site
  mentioned it in one panel; `llms.txt` — the file written expressly for models —
  listed the HTTP API and neither of the two things built for agents.

  - `llms.txt` gains a section for the MCP server and the extension, with the
    install line for each. An index that omits the two most agent-native things
    it indexes is the one omission that matters in a file only agents read.
  - The **159 generated pages** now link the API from their footer. `llms.txt`
    told readers to "prefer the API over scraping these pages" while those very
    pages offered no route to it — two generated artifacts disagreeing about how
    a machine should read the catalog, each looking fine alone. `apiUrl` is now
    one value in `build-pages.ts` feeding both, rather than computed inline for
    one of them.
  - The footer carries the MCP server, the Marketplace and Open VSX. It is the
    only row on every view, so it is where somebody who never opens Data & Alerts
    learns they exist.
  - Each panel card ends with somewhere to go — npm, the developer hub, the
    Marketplace — because a command suits people who already decided and a link
    suits everyone still deciding. The editor card previously linked only Open
    VSX, so the marketplace most people use was the one route not offered.
  - Marketplace, Open VSX, npm and both install commands moved to `src/lib/links.ts`.
    `llms.txt` is generated under plain Node, where `src/config.ts` cannot be
    imported at all — it reads `import.meta.env`, which is undefined there and
    throws on first access. Two copies of a marketplace URL is one wrong URL
    waiting to happen.

- **Learn lesson 7 covers the monitor that checks its own title.** "How this site
  never goes stale" described the pipeline and stopped. It now closes on the job
  that reads the published site every afternoon, why reading the live site
  catches four failure modes where reading the repository catches one, and the
  transferable version: monitor the promise you made to the reader, not the
  machinery you built to keep it.

- **The Marketplace listing shows the product instead of describing it.** The
  published page carries no image at all, so a reader has to take a sentence's
  word for what an annotation looks like — while a real screenshot of the
  extension running has been sitting in the repository since the promo re-cut.
  `vscode/README.md` now carries `assets/promo-frames/04-editor.png` by absolute
  URL, because the file lives outside `vscode/` and a relative `../assets` path
  is never packaged: the image would not be broken on the rendered page, it
  would simply not be there. The frame earns its place rather than decorating —
  its middle call is `gpt-5-mini` with no `max_tokens`, and therefore no
  ceiling, which is exactly the case that shipped broken in 0.1.5.
  `galleryBanner` was unset, so the header rendered on the default background;
  it is now the project's own `#2456E6`, dark. The keyword list — already
  expanded to 28 for the categories 0.1.7 exists to ship — gains `qwen` and
  `kimi` to reach exactly 30, the cap above which the Marketplace refuses the
  upload outright. Both are families the catalog prices and `vendor-ids.ts`
  already strips a route prefix for, so neither tag claims something the
  extension cannot do. None of it is live: the published listing is still 0.1.6.

## 0.6.0 - 2026-08-04

**The catalog stops being a website.** It now answers on the line of code that
chooses a model, inside a coding agent, and over a keyless API — and every
surface it reaches carries the same paperwork: a source, a confirmation date,
and a mark on the prices nobody has adjudicated. That is the claim a competitor
cannot match by shipping a package next week, and it is why an MCP server and an
editor extension are one release rather than two.

The second thread is the repository being honest about itself, which took more
work than the first. Six defects were found by a person looking at the screen
rather than by 735 tests and six gates, and two of them had already shipped to
the Marketplace. Every one produced a plausible wrong answer — real numbers,
correct arithmetic, describing something nobody had written — rather than an
error. The gates added in response are the substance of this release as much as
the features are.

Something now watches the promise from outside, too: a daily job that reads the
**published** catalog rather than the repository, because between a price moving
upstream and a visitor seeing it there are four places to fail and checking the
file in git catches one of them.

### Added

- **A VS Code extension** (`vscode/`). The catalog, in the one place where a
  model is actually chosen: the line of code naming it. Write
  `model="claude-sonnet-5"` and the rates appear beside it; hover for the full
  rate card, the confirmation date and the vendor page the number came from.

  It is a linter for model choice rather than a calculator in a sidebar — a
  calculator in an editor is only the website with worse ergonomics. What an
  editor can do that a web page cannot is notice things: a `max_tokens` near a
  model id becomes an output ceiling in money, deprecated and disputed rows
  reach the Problems panel, and an Explorer view lists every model the whole
  repository calls, dearest first.

  Everything is _Information_ severity, never a warning. None of these are
  mistakes, the extension has no idea what the code needs, and a squiggle that
  calls a defensible decision wrong is how a linter gets uninstalled. The
  cheaper-model suggestion is off by default for the same reason: it rests on
  the capability estimate, which this project calls illustrative rather than a
  benchmark, so it is an opinion where the rest are facts.

  Chosen over a browser extension deliberately. The Marketplace has no review
  queue, so a price-handling fix ships the same day — which matters more here
  than anywhere, because "never stale" is the whole premise. It needs no host
  permissions, so the privacy story survives intact. And it reaches people who
  are metered per token rather than flat-rate chat subscribers, for whom a cost
  readout is a curiosity.

  Three things the build learned the hard way, each now a gate:

  - **The catalog id is not always what anyone types.** Roughly half the catalog
    carries the upstream feed's routing prefix — `gemini-gemini-2.5-flash`,
    `xai-grok-4.5`, `zai-glm-5`. Scanning for catalog ids alone found OpenAI and
    Anthropic and silently missed every other provider, which looked exactly
    like working. `vendor-ids.ts` strips known prefixes, and a test fails the
    build when the catalog grows a family nobody has classified.
  - **The tokenizer must not be bundled.** Inlining it took the extension from
    19.7 KB to 3,368 KB — two megabytes of rank tables loaded by every editor
    window whether or not anyone ran the estimate command. It is external and
    vendored as four files; `check:footprint` enforces a 100 KB bundle budget
    and resolves each external, because the failure mode of a missing one is
    exact counting silently degrading to an estimate.
  - **An extension that fails invisibly is worse than one that crashes.** Every
    refresh was fired as `void refresh(...)`, so an exception left the screen
    unchanged and said nothing. Failures now reach an output channel and the
    status bar, every early return records why, and `check:activation` drives a
    full refresh over a real document and fails if nothing is drawn.

  See [vscode/README.md](vscode/README.md).

- **A promo video, built from the real interface.** The two sibling repositories
  draw their promos in PIL because they are command-line tools with nothing to
  film. This one has an interface, and the rule here is that a claim on screen
  must be true of the code — so every screen in the video is a genuine Playwright
  screenshot of the built site, showing real prices from the committed catalog,
  in the site's own three typefaces. `tools/make-promo.py --check` fails if a
  captured model has been renamed or retired, or if rates have moved far enough
  that the saving shown on screen is no longer what the engine would compute:
  the screenshots stay current because they are captured, so the risk is the
  hand-written captions rotting around them. See [docs/PROMO.md](docs/PROMO.md).
  It opens on a title card because GitHub's inline player takes its thumbnail
  from frame 0 and offers no `poster` a README can set — the hero clip begins
  near-black, so the front page showed an empty rectangle until someone pressed
  play.

  Re-cut on 2026-08-04 to 2:08, adding a scene for the editor extension. Its
  screenshot is the only one in the film that Playwright could not take — it
  drives a browser and cannot photograph an editor — so it is a native crop of
  VS Code running the published extension against the published catalog rather
  than an editor drawn in PIL, which would have put a mockup on the one frame
  claiming the product notices things. The frame happens to prove the 0.1.6
  ceiling fix on its own: `gpt-5-mini` shows a rate and no ceiling while sitting
  between two calls that have one.

  Two things the re-cut settled that had been written down as open questions.
  The **freshness-date artifact fixed itself**: `docs/PROMO.md` had recorded that
  three frames showed a fabricated `lastChanged` and predicted that re-capturing
  alone would clear it, and it did. And the **end-card letterbox crop is now
  measured rather than hard-coded** — the new clip came back with no bars at all,
  where the old constant would have cropped 260 good rows out of it.

- **`npm run check:encoding`**, in `verify`. Fails on a UTF-8 BOM, on invalid
  UTF-8, and on double-encoding. Detection is a round-trip rather than a list of
  suspicious characters, because a pattern list both misses real cases and flags
  innocent text.
- **`npm run check:test-badge`**, in `verify`. The `tests-` badge was the last of
  the README's four counted figures with nothing holding it to anything, and the
  only one that had actually rotted: corrected by hand at 533, then 559, then
  580, then 715, every time after somebody noticed rather than before.
  docs/TESTING.md went further and twice published a total that was not the sum
  of its own list. The check asks every suite what it contains — `vitest list`
  and `playwright test --list`, collection rather than a second full run — adds
  the answers up, and fails if the badge, its alt text, the total on
  docs/TESTING.md or any per-suite figure there disagrees. Which suites exist is
  discovered rather than listed, because that differs by branch: the honest total
  is 580 without the VS Code extension and 715 with it, so a hard-coded number
  would be wrong on one of them by construction.

  It then missed one anyway, which is the more useful half of the story. Those
  patterns hold the places a count is _expected_ — the badge, its alt text, the
  total, each suite's two entries — and the README stated the figure a sixth
  time, in the documentation table, two hundred lines below a badge that
  disagreed with it. The check passed on a day the README was wrong. It now also
  sweeps every `N tests` in both documents and requires each one to be a figure
  some suite actually reports, which refuses a wrong number without anyone having
  predicted where it would appear. CHANGELOG.md is deliberately not swept: "22
  tests" in the entry that shipped 22 tests is correct, and holding history to
  today's total would mean rewriting the past every time a test is added.

- **An MCP server** (`mcp/`, `@promptspend/mcp`) for Claude Code, Cursor and
  Windsurf. The category already has one, with more tools and data this project
  does not hold — so this does not compete on breadth. It competes on the one
  thing the competing server's own documentation does not offer: every price it
  returns carries its source and the date it was last confirmed, and disputed
  prices are marked rather than quietly resolved. That matters more to a model
  than to a person, because a model handed a bare figure repeats it with
  whatever confidence the sentence implied.

  `estimate_cost` is the tool a price lookup structurally cannot provide: it
  runs **this repository's cost engine**, imported rather than reimplemented, so
  it accounts for compounding conversation history, cache writes, long-context
  tiers and reasoning tokens — and cannot report a figure that disagrees with the
  calculator. A test compares against `compareModels` directly rather than
  trusting the import still exists.

  Because MCP tool definitions load into context on _every_ turn, the server's
  own overhead is measured, budgeted at 900, checked in CI and published:
  **~700 tokens**. The README figure is asserted against the actual manifest.
  See [mcp/README.md](mcp/README.md).

- **`verify / mcp`** in CI: typecheck, 22 tests, the footprint budget, a bundle,
  and a startup gate that spawns the built binary and speaks MCP to it. That last
  one exists because it caught three faults everything upstream called fine —
  `tsc` does not rewrite `paths`, Node's ESM loader needs the `.js` extensions
  `moduleResolution: bundler` lets the source omit, and a shebang banner landed on
  line 2 of a file that already had one. Vitest resolves the first two itself, so
  only running the artifact could find them.
- **A browser suite**, gating CI as `verify / e2e`. Playwright at four viewports
  — 320, 390, 768 and 1280 — with touch emulation on the narrow three, because
  the 44px target rules live behind `@media (pointer: coarse)` and without it the
  run silently checks the desktop stylesheet on a narrow screen. It runs against
  the **built** site, since the 159 generated pages only exist after
  `build:pages`. 0.2.0 called this "the next investment"; this is it arriving.
  The remaining half — axe and screenshot diffing — is still open, and named in
  [docs/DEFERRED.md](docs/DEFERRED.md).
- **The README badges are held to the numbers that produce them.** `check:budget`
  asserts the payload badge against the gzipped bundle, and `validate:catalog`
  asserts the model and provider badges against the catalog. Three hand-written
  figures had already gone stale — the test total, the bundle size, and counts
  that move every morning the sync adds a row — so the scripts that know the real
  number are now the things that keep the README honest. The test-count badge
  was the exception, on the reasoning that the only thing which knows it is a
  test run — until `check:test-badge` above settled it by asking each runner what
  it _contains_ rather than running it a second time.

- **A monitor for the promise itself** (`.github/workflows/freshness.yml`).
  Every other check in this repository asks whether the code is correct. This one
  asks the only question a visitor has: is the published catalog actually
  current? It reads `promptspend.com/data/pricing.json` daily at 15:00 UTC — four
  hours after the sync, so a slow run is not mistaken for a stale one — and
  alerts if `generatedAt` is more than two days old.

  **It reads the live site rather than the repository, and that is the design.**
  Between a price moving upstream and a visitor seeing it there are four places
  to fail: the sync errors or its sources go degraded; the sync raises a review
  flag and the pull request sits unmerged; the deploy fails after a green sync;
  or Pages serves a stale artifact. Checking the file in git catches the first.
  Fetching what the site serves catches all four, because it asks from where the
  answer matters.

  Two days rather than one, because the sync runs daily: one missed morning is a
  transient and two is a fault. It opens a single issue carrying a triage order,
  reuses it instead of filing a duplicate every morning, closes it on recovery,
  and fails the run so the alert arrives as email as well as a notification.

  It exists because the sync failed at the pull-request step on 2026-08-04 —
  Actions had read-only permissions, so it pushed a branch and could not open the
  PR — and nothing surfaced that. The site served a day-old catalog until
  somebody happened to open the Actions tab. A project whose whole premise is
  that the numbers are never a year out of date needs something that notices when
  they are.

### Changed

- The site, the developer hub and `llms.txt` now say what makes this different
  rather than leaving a reader to infer it. Data & Alerts gains a **Use it where
  you work** panel, placed above the trust ladder deliberately: the ladder argues
  the numbers are believable, and this is the payoff — the same numbers, with the
  same paperwork, in an editor.
- **Compare now prices the shortlist it lets you build.** The page let you
  assemble a selection and showed you none of its money — the bill was a tab
  away on Estimate — so it answered "which of these is expensive relative to the
  others" rather than "what do these cost", which is the question someone
  comparing prices actually has. The selection now appears beside the chart,
  cheapest first, each with its monthly cost at the workload already set, the
  cheapest tagged and the priciest expressed as a multiple and a monthly delta.

  It reads `estimator.rows` — the same array the cost cards render, not a
  recalculation. Two different numbers for one model on two tabs of one site
  would read as a pricing error rather than the plumbing mistake it would be. A
  browser test walks both pages and asserts every shared model reports the same
  figure, confirmed by doubling one side and watching it fail.

  It was first placed in the hero, above the chart, which reintroduced exactly
  the problem it was added to solve: clicking a dot changed a panel that had
  already scrolled out of the window. The chart and the panel now share a row
  and the panel is sticky, so the choice and its consequence are in one view.
  Below 1080px the row stacks and the panel goes static, since pinning it there
  would park it on top of the chart it describes.

- **The value map no longer prints one model name through another.** Every label
  was drawn 15px above its dot regardless of what was already there, so the
  frontier cluster — models within a few capability points and a couple of
  dollars of each other — printed straight through itself. Placement now tries
  four positions and drops a label that fits nowhere; it remains in the tooltip
  and the table, and an unreadable label takes its neighbor down with it.

  A second pass fixed a collision the first could not see: candidates were
  bounded against the svg edge rather than the plot area, so a cheap model's
  label sat in the left gutter and printed over the y-axis tick numbers. A tick
  is not a model, so the label-versus-label check was blind to it. The browser
  test now compares every label against the axis text as well.

- **A dot's details appear on keyboard focus, not only on hover.** Focus set the
  hover state to `(0, 0)` while the tooltip renders only when `x > 0`, so
  tabbing to a dot showed nothing at all. The `aria-label` carried the same
  information, which is why a screen reader was unaffected and the axe pass had
  nothing to report — the person it failed was someone sighted using a keyboard,
  the case that falls between the two things being checked. The chart's caption
  also now says the dots are interactive, which it never did.
- **The MCP server is now on the landing view**, not only inside Data & Alerts.
  It was findable one way: open a tab most visitors never open. The hero copy is
  capped at a readable measure, which left the right of that row empty on a wide
  screen, so the card sits there — a sentence, the install command, the measured
  per-turn cost, and a link through to the full panel. Below 1080px the row
  becomes one column and the card follows the copy.

  Two things the browser suite caught before this shipped, both the class of
  fault that only exists at a particular width or in a particular input device:
  the install command was set at `0.72rem`, rendering at 11.5px against a floor
  of 12, and the scrollable `<pre>` needed a tab stop so a keyboard can reach the
  end of the line. Adding it moved the initial payload from 81 KB gzip to 82, and
  `check:budget` refused the build until the README badge said so.

  Under the copy sit four figures — models, providers, rows read against a
  vendor's own page, and a zero for accounts, trackers and cookies. Each is
  **derived from the catalog being displayed**, including the vendor count,
  which is now `Catalog.vendorVerifiedCount()` rather than a literal. It is the
  number this project is really selling, so it is precisely the one that must
  not be a figure somebody forgot to raise after a verification pass. The
  figures take the reader's chosen accent, like the eyebrow and the emphasised
  word in the headline; at 25.6px and weight 700 they are large text, so the
  3:1 threshold applies, and `contrast.test.ts` already checks every accent
  against every surface it can land on.

- **Both install commands gained a copy button.** They sit in boxes that scroll
  sideways, because the command does not fit a phone and shrinking it below 12px
  is not allowed — which makes selecting one by hand genuinely awkward, since the
  text moves under your finger. The button is the realistic way to get it.

  Laid out with flex rather than an overlay: an absolutely-positioned button
  sits on top of text that then scrolls underneath it. The first attempt used
  `align-self: stretch` and produced a control 78px tall and 60px wide, shaped
  by the height of a scrollbar rather than by what it does.

  A failed write is reported rather than swallowed, because silence is
  indistinguishable from success and the user would paste whatever was on the
  clipboard already. There is a browser test for it, and it has to be a browser
  test: `clipboard.writeText` requires transient user activation, so a
  programmatic click is refused and only a trusted event proves the thing works.

- The promo video gains a scene for it. Same rules as the rest of the film: real
  figures, the site's own typefaces, no mockups, and the honest comparison is a
  price beside a price-with-its-paperwork rather than a competitor's name.
- **A vendor-verification pass, taking first-party coverage from 16 of 70 rows
  to 43.** `verifiedUrl` — the link to the page that was actually read — goes
  from 17 rows to 44. Anthropic's, OpenAI's, Google's, xAI's and DeepSeek's own
  pricing pages were read on 2026-08-03 and compared against the published
  catalog; **all 27 figures matched the feed exactly**, which is worth stating
  rather than burying, since it is evidence the automated source has been
  accurate for these models.

  The entries record **provenance only — no `pricing` block**. That is the
  point: a hand-written price wins every future conflict and therefore freezes,
  so writing one down when nothing needed changing would trade a
  self-correcting number for a stale one. The rate keeps flowing from the feed;
  what is added is the evidence.

  What could not be verified is named rather than quietly rounded up. Mistral
  Large 3 and Medium 3.5, Command A, every Kimi and MiniMax row and GLM-5-Code
  do not appear on their vendors' own pricing pages at all; Gemini 3 Pro
  Preview, Grok 2/3/4/4.1-fast and DeepSeek R1/V3/V3.2 are missing from the
  pages that carry their siblings. Aggregators have numbers for all of them,
  which is exactly the source this catalog refuses. Those rows stay labeled
  `litellm`. See [docs/DEFERRED.md](docs/DEFERRED.md).

### Fixed

- **The sync's own pull requests were the one class of change reaching `main`
  without `verify` having run.** GitHub deliberately does not trigger workflows
  for events created with `GITHUB_TOKEN`, to stop a workflow triggering itself
  forever. The daily sync opens its review pull requests with exactly that token,
  so those PRs arrived carrying only the checks that run on their own schedule —
  CodeQL — and none of the catalog validation. A pricing change, the one thing
  this repository exists to get right, was the thing arriving unchecked.

  Found on a pricing PR that had to be verified by hand before it could be
  merged. CI now also triggers on pushes to `pricing-sync/**`, which sidesteps
  the token restriction entirely and needs no credentials — where the obvious
  alternative, passing a fine-grained PAT to the action, needs a secret that can
  open pull requests.

- **The VS Code extension shipped twice with faults that produced plausible
  numbers rather than errors.** Both reached the Marketplace, and both were
  found by a person reading the screen rather than by any of the 735 tests or
  six gates.

  **0.1.4 reported every token count as an estimate**, including for
  OpenAI-family models, where running the real tokenizer instead of a calibrated
  ratio is the entire claim. Three layers, each discovered by shipping the one
  above it: esbuild leaves a dynamic `import()` of an _external_ module as a real
  `import()` even in a CommonJS bundle, so Node's **ESM** resolver applies the
  `default` condition and wants `dist/lite.js` — `.vscodeignore` shipped the
  `require` condition's `.cjs`; `lite.js` turned out to be a seventy-byte stub
  re-exporting from a content-hashed `chunk-*.js`; and that chunk imports
  `base64-js` from a different package directory. `check-footprint` had proved
  the externals resolved — with `createRequire().resolve`, which is CJS
  resolution, so it found the `.cjs` trio and passed. Nothing threw at any point:
  `loadEncoder` catches a failed import and falls back to a labeled estimate,
  which is what it is for.

  `npm run check:package` is the answer. It asks `vsce ls` what would be
  packaged, copies exactly those files to a temp directory, and runs the encoder
  from them alone. Resolution and packaging cannot be checked separately —
  the fault lived in the gap — and checking entry points cannot see an import one
  level down. It reproduced all three failures before they were fixed.

  **0.1.5 let a call borrow the `max_tokens` from the call above it.** The
  forward search stopped at the next model id; the backward search stopped at the
  previous one, which is the obvious bound and the wrong one, because a cap
  between two model ids sits inside the earlier one's forward window. A call with
  no cap of its own displayed a ceiling computed from its neighbor's: a real
  number, correct arithmetic, describing a request nobody had written. Backwards
  now stops where the previous match's forward search stopped, and the
  configuration case it exists for — a cap written above the model — has a test
  of its own.

- **`Unexpected token '<'` was all three catalog consumers had to offer when the
  catalog was not JSON.** On 2026-08-03 the published URL answered one request
  with the site's own `index.html`. The MCP server, the Worker and the VS Code
  extension all fetched and parsed without checking what had come back, so the
  symptom was the parser's confusion rather than the fact that a web page had
  arrived where a catalog should be — and in an agent context that bare syntax
  error is what a model relays to whoever asked for a price.

  All three now check the content type before parsing and report the status, the
  type and the first bytes. **The message stops there.** The cause was never
  established — roughly eighteen fetches immediately afterwards, from Node, from
  the editor's own runtime and from curl, all returned the catalog — and a
  deploy in flight and a cold CDN edge are both plausible and neither was
  confirmed. An earlier draft of that message asserted one of them; an error
  that names a cause nobody has verified sends the next reader down a road that
  may not exist. The wording is byte-identical in all three files so it cannot
  drift.

  All three also attempt the fetch twice, 400 ms apart, because the failure did
  not reproduce and a second attempt would have survived it. This is **not** a
  bundled fallback or a cache by another name: nothing stale is served, one
  request is simply given a second chance before the answer becomes "the catalog
  is unreachable".

  The fetch path was the one part of each package that nothing had ever
  executed — every existing test injected a fake fetcher or a stubbed origin —
  so the code that has to work over a real network was the only code untested.
  `mcp/` and `vscode/` now drive it against a loopback server; `api/` drives its
  stubbed origin through the same shapes, since workerd has no `node:http`.
  Writing those tests exposed a harness bug of their own: `fetchAndStore` writes
  under `ctx.waitUntil`, so a previous test's write landed after the next test's
  `beforeEach` delete and the persistently-bad-origin case was passing as a 200
  in 17 ms against a good cached catalog.

- **Every model in the published catalog claimed its price changed the same
  morning.** All 70 rows carried `provenance.lastChanged: 2026-08-02`, including
  the twelve whose `lastVerified` is pinned by a hand-written override to the
  day before, and including models the pricing changelog records no 08-02 change
  for at all. Two faults, one visible symptom. `mergeCatalog` fell back to
  today's date whenever the published row carried no `lastChanged` — which was
  every row, the first time the run met a catalog written before the field
  existed — so the migration stamped the entire catalog instead of leaving the
  history it did not know. And it decided "changed" with its own comparison of
  `input` and `output`, while the changelog compared all thirteen pricing
  fields: a cached-input or long-context move was reported as a **Price** change
  and simultaneously left `lastChanged` on the old date. The date is now carried
  forward untouched unless `pricingChanged` — the changelog's own comparison,
  exported from `scripts/lib/diff.ts` so a second opinion cannot form — says the
  model's rates moved, and a row published without the field keeps none rather
  than being given a date that asserts a change nobody made. This is the field
  the whole project rests on: one that reads "changed today" for everything
  carries less information than an empty column, and it reads as confidence.
- **The published catalog still carried those dates, and the fix would have
  preserved them forever.** Stamping correctly from now on does not unstamp what
  already shipped: `mergeCatalog` carries `lastChanged` forward untouched when
  rates hold, so all 70 fabricated dates would have persisted until each model
  independently moved. `provenance.lastChanged` is therefore removed from every
  published row. The pricing changelog is the evidence, and it is unambiguous:
  of the 43 **Price** lines recorded to date, all 43 are a field going from
  absent to a value — a rate gaining coverage, not a vendor changing one — and
  the 70 **Added** lines are the cold start. No genuine price movement has ever
  been observed, so no date can honestly be backfilled; the field starts
  accumulating from the next real move. The catalog fingerprint is unchanged at
  `4a97d95b2d1e26c0`, which is the proof that no price, source or verification
  date was touched — `catalogHash` deliberately excludes `lastChanged`.
- **`pricesLastChanged()` fell back to the build date, so the display layer told
  the same lie independently.** With no model carrying a date it returned
  `generatedAt` — meaning the header, the footer, the Data & Alerts panel and
  the `PRICES CHANGED` pill on the results panel would have announced a fresh
  price change every morning the site was rebuilt, regardless of the catalog.
  Removing the bad data alone would not have fixed it; it would have moved it.
  The method now returns `null`, and each of the five surfaces states plainly
  that no change has been recorded, in the register that surface uses.
- **Nothing was checking that the provenance dates were possible.** `lastChanged`
  after `lastVerified` says a price moved after the last time anyone looked at
  it. Twelve rows shipped in exactly that state. The schema validator could not
  catch it — both fields are individually valid dates and only their
  relationship is impossible — so `validate:catalog` now asserts it directly and
  fails the build with the offending ids. Verified by reinstating the shipped
  contradiction and confirming a non-zero exit.
- **The documentation described a field that no longer appears.** The README's
  catalog example, the developer hub's worked `curl` and its prose all presented
  `provenance.lastChanged` as something a reader would get back — the hub going
  as far as printing an example response, directly under the command that
  returns something different. All three now mark it optional and say what its
  absence means: no change on record, never unknown freshness, since
  `lastVerified` answers that and is always present. `docs/ARCHITECTURE.md`
  records the invariant and both lessons; `docs/TROUBLESHOOTING.md` explains the
  empty field to anyone who lands there thinking it is broken. The OpenAPI
  schema needed nothing — it already required only `source` and `lastVerified`.
- **`docs/TESTING.md` contradicted itself about browser coverage.** One section
  documents the Playwright suite in detail; another still said those same
  guarantees were "not currently held by a test" and that Playwright "is the
  next investment". The second was written before the suite landed and was never
  revisited. Accessibility is the gap that actually remains — nothing runs axe —
  and the section now says that instead.
- **The model pages claimed the tokens were in stock.** Every generated `Offer`
  carried `availability: https://schema.org/InStock`, which asserts holding
  stock for sale — false in every particular, since the rate is the vendor's and
  the page links to the vendor's own page to prove it. Removed. It was also the
  strongest signal inviting Google to grade a price reference as a shop, which
  is how a catalog that sells nothing came to be sent a Search Console report
  asking for a shipping policy and a returns policy.

  Four of the five fields those reports asked for stay missing on purpose.
  `aggregateRating` and `review` do not exist because nobody rates a price list,
  and inventing them is the specific thing Google calls a manual-action offense.
  `shippingDetails` and `hasMerchantReturnPolicy` describe a transaction that
  never happens. `image` would mean attaching a photograph of something else to
  an API endpoint. The markup is already valid for what these pages are —
  Google's own split puts editorial pages "where people can't directly purchase
  the product" under product snippets, which need only `name` plus one of
  `review`, `aggregateRating` or `offers`. `docs/PAGES.md` records which
  warnings are permanent so the next person to receive one does not "fix" it.

- **The MCP readme's worked example was not the response the server returns.**
  It was labeled as what an agent receives for `gpt-5` and showed that model as
  `source: vendor` with a `verified_url`, while the published catalog had it as
  `litellm` with neither — aspirational when written, and made mostly true only
  by the verification pass above, which is the wrong reason for an example to
  become correct. It is now pasted from a live `get_price` call against the
  published package, including the `upstream_stale` field the hand-written
  version omitted, with a line noting that the date will age and the shape will
  not. Same defect and same fix as the developer hub. The npm readme is only
  replaced on publish, so the corrected example needed a release to reach the
  package page at all.
- **0.1.2 shipped announcing itself as 0.1.1.** `SERVER_INFO.version` in
  `schema.ts` is a literal and nothing read `package.json`, so bumping the
  package left it behind — and `--version`, plus the `serverInfo` an MCP client
  reads during the handshake, both reported the older number. Every gate passed,
  because not one of them compared the two. A server misreporting its own
  version is the same defect this project exists to catch, one level up, and a
  client that trusts `serverInfo` has no way to notice. **0.1.3** corrects it and
  adds the test that makes the drift impossible, verified by reinstating the
  mismatch and confirming a red suite.
- **Ten `undici` advisories, pinned open by the test toolchain.** Two high and
  eight medium, in `worker/` and `api/`, all fixed upstream in undici 7.29.0 —
  which nothing could install, because `@cloudflare/vitest-pool-workers` pulls
  `miniflare`, and miniflare pins undici to exactly `7.28.0`. Every package
  involved was already on its latest published version, so there was no upgrade
  to take and Dependabot's security job was failing rather than opening a pull
  request: it was correctly reporting that it could not construct a fix.

  Worth stating precisely, because the severity reads worse than the exposure:
  `npm ls undici --omit=dev` is **empty in both packages**. It reaches the tree
  only through the local test runner, never the deployed Worker, which uses the
  Cloudflare runtime's own fetch. Nothing vulnerable was ever served.

  Resolved with an `overrides` entry forcing 7.29.0 in both. The exact pin
  suggested miniflare wanted that version specifically, so this was tested
  rather than assumed: 84 worker tests and 29 API tests pass unchanged against
  the newer undici. Remove the override once miniflare relaxes the pin.

- ESLint no longer walks `.claude`. A git worktree lands there as a complete
  second copy of the repository, and the path-scoped override that gives the
  service worker its globals matches `public/sw.js` but not
  `.claude/worktrees/<branch>/public/sw.js` — so a checked-out branch failed the
  lint with twenty-one undefined-global errors in a file that is fine where it
  actually lives.
- **A long install command in the new panel pushed the page sideways at 320px.**
  Grid children default to `min-width: auto`, so the column refused to shrink
  below one unbreakable token and widened the whole data grid. The browser suite
  named the health panel as the offender, which was true and misleading — it was
  a victim of a sibling that would not narrow.
- **README.md was mojibake on the public repository page.** A Windows read/write
  pair that disagreed about encoding: PowerShell 5.1 reads an un-BOMed file as
  the system ANSI codepage while `Out-File` writes UTF-8 with a BOM, so every
  non-ASCII character went one layer deep and the pipeline diagram became noise.
  Nothing caught it — the result is valid UTF-8 and valid markdown, and Prettier
  obligingly re-padded the tables around the now-wider cells.
- **The logo sat off-center.** `assets/logo.png` had 9px of padding on the left
  and 167 on the right, so `align="center"` centered a canvas whose artwork did
  not fill it. A fixed canvas is a guess about text metrics, and the font lookup
  walks a fallback list, so the error differed per machine. Both the README logo
  and the video's end card are now cropped to what was actually drawn.
- The README's call to action pointed at the `github.io` address, which 301s to
  `promptspend.com`. Three such links now go direct.

### Removed

- The pre-publication audit report, its `.docx` duplicate and the response to it.
  Three files under the project's former name describing a state it has left,
  linked from nowhere. The one claim in them not recorded elsewhere — three
  OpenAI prices verified against the vendor page — is already in the catalog as
  `source: vendor` with the date and the URL, which is where the API serves it
  from. Git history keeps the documents.

## 0.5.0 - 2026-08-02

The catalog stops being only a calculator and becomes something other software
can depend on: 159 pages a search engine can read, and an API a program can call.

### Added

- **159 crawlable pages**, built from the catalog after every deploy: one per
  model, one per provider, a curated set of head-to-heads, and three index
  tables. Each carries its own rate card, three monthly bills costed by the same
  engine as the calculator, its rank in the catalog, cheaper alternatives and its
  provenance. The app is one URL whose views are client state, which is right for
  a tool and useless for search — nobody types "LLM cost estimator" into Google.
  See [docs/PAGES.md](docs/PAGES.md).
- **A public pricing API at `promptspend.dev`** — keyless, CORS-open, read-only,
  OpenAPI 3.1 described, with a developer hub documenting it. JSON and CSV, edge
  cached, freshness on every response. A separate Worker with **no database, no
  KV and no secrets**: it reads one public file and serves it in several shapes.
  See [docs/API.md](docs/API.md).
- **IndexNow**, fired from the existing price-change workflow, submitting exactly
  the pages a reader would now see differently. Bing, Yandex, Seznam and Naver
  consume it; Google does not, which is stated rather than implied.

### Changed

- `check:seo` now covers every generated page: unique titles and descriptions,
  a self-referencing absolute canonical, valid structured data, a policy with no
  `unsafe-inline`, a sitemap entry, and that **every internal link resolves to a
  file that exists**. That last one catches the failure with no symptom — the
  page renders perfectly and the link is dead.
- `sitemap.xml` moved out of `vite.config.ts` into `scripts/build-pages.ts`. It
  has to list the generated pages, and the Vite config has no idea they exist.
- The footer links to the model index, the provider index, the comparisons and
  the pricing API, so nothing depends on the sitemap being the only way in.

- Contact address is `info@promptspend.com`; `hello@` has been retired.
- Five major dependency bumps, including vitest 3 → 4 — the repository had been
  running two majors of one test runner. The React Compiler rules that arrived
  with `eslint-plugin-react-hooks` 7 found four real problems, all fixed.
- `main` is protected against force-pushes and deletion, configured so the daily
  pricing sync can still commit.
- The catalog stays feed-driven by decision: a model the feed does not carry is
  not hand-added, because that price would freeze with nothing able to correct
  it. See `$coverage` in `data/pricing-overrides.json`.

### Fixed

- **The pricing API served its own stale copy back to itself.** `caches.default`
  and the cache behind `fetch()` are the same cache, keyed by URL, so storing the
  catalog under its own origin URL overwrote the entry the next fetch would read.
  It "revalidated" every five minutes by re-reading its own day-old copy and
  re-stamping the timestamp — freshness looked perfect and the body never moved.
  Found in production, eighteen minutes adrift.
- **`robots.txt` on the hub told agents not to call the API it documents.**
  `Disallow: /v1/` was meant to keep thin JSON out of search results, but
  robots.txt governs _fetching_ and assistants apply it to user-initiated
  requests. `X-Robots-Tag: noindex` does that job without making the data
  unfetchable.
- Twelve fixes found by clicking through the live site: the CHECK popover was
  clipped by its scrolling container _and_ dismissed by reaching for that
  container's scrollbar; the Atom feed link opened raw XML in the same tab and
  now copies the address instead; nine display names that had become page
  titles; ticker spacing; the CHEAPEST flag now shares the corner the price
  delta uses; every sortable column carries a marker, not just the sorted one;
  the alerts panel is two evenly-weighted columns.

### Notes

- The generated pages ship **no JavaScript**. The only `<script>` is the JSON-LD
  data block, admitted to the policy by its exact SHA-256 rather than by
  `'unsafe-inline'`, with the hash computed over the string actually emitted.
- Comparison pages are curated, not combinatorial: 2,346 pairs exist, 75 are
  worth a page. Both models current, different providers, within 3× on blended
  rate. Reaching the ceiling is logged — a page set that quietly shrank looks
  exactly like one that is complete.

## 0.4.0 - 2026-08-02

**TokenTally is now PromptSpend**, on `promptspend.com`, with the developer
surfaces on `promptspend.dev`. The rename is mechanical; the interesting part is
that a domain move is the cheapest moment to fix discoverability, and the most
expensive one to get wrong.

### Changed

- Renamed throughout: wordmark, package names, the repository
  (`AndrewAvery7/promptspend` — GitHub redirects the old path), the Cloudflare
  Worker, and the D1 database.
- `localStorage` keys moved from `tt.*` to `ps.*`, **with a migration**. Renaming
  them outright would silently reset everyone's theme, which reads as a bug
  rather than a rebrand.
- The `List-Id` header is now domain-scoped (`alerts.promptspend.com`) as RFC
  2919 asks. Mail clients group and filter on it, so a bare label was wrong.

### Added

- **Open Graph images.** There were none, so every share of this site has
  rendered as a bare link. The card also had to be copied into `public/` —
  `assets/` is repository documentation and is never served, so the image
  existed but no crawler could ever fetch it.
- Canonical link, `og:url`, `twitter:image`, and `WebApplication` structured
  data — all absolute, all generated from one `SITE_URL` value.
- Generated `robots.txt`, `sitemap.xml` and the Pages `CNAME`. A committed
  sitemap carrying a stale domain is worse than none: it actively tells Google
  to index somewhere the site no longer is.
- `npm run check:seo`, which asserts all of the above against the **built**
  artifact. Everything it checks fails invisibly — the page still renders, the
  build still passes, and the traffic simply never arrives.
- [docs/DOMAINS.md](docs/DOMAINS.md): the architecture, the cutover runbook, the
  rollback, and an inventory of every remaining place a hostname appears.

### Removed

- The KV binding. Nothing ever read it. An unused binding is a claim about what
  the Worker can reach, and that claim should be true.

### Fixed

- The `package.json` description carried a double-encoded em-dash, from an
  earlier edit made with PowerShell's `Get-Content`/`Set-Content` — which reads
  as ANSI without an explicit encoding and re-encodes UTF-8 into mojibake.

## 0.3.0 - 2026-08-02

Price alerts, in both the forms `0.2.0` described as planned. The Data & Alerts
view previously carried two cards reading "PLANNED — NOT BUILT YET"; they are
now working features, and the rule that put those labels there — never render a
control that cannot do what it appears to offer — is what governs their
behavior when a deployment has no API configured.

This adds a server to a project that did not have one. That is a real change to
what the site is, so the privacy and security documents were rewritten rather
than appended to.

### Added

- **Browser push.** A notification when a price moves, for the whole catalog or
  just the models you follow. Nothing personal is stored: a push subscription is
  an opaque URL the browser issues.
- **Email alerts**, weekly digest or instant, with double opt-in, RFC 8058
  one-click unsubscribe, and preference management from a signed link.
- **The alerts API** (`worker/`) — a Cloudflare Worker on D1 and KV, deployed
  separately from the site with its own tests and its own package.
- **RFC 8291 push encryption, written out** rather than imported. The mainstream
  library targets Node's crypto module and will not run unmodified on Workers,
  and a dependency that can read every notification body is one worth not
  having. Verified byte for byte against the worked example in RFC 8291 §5 —
  the only test here measured against an external authority instead of our own
  expectations, because a round-trip test passes just as happily when both
  halves share a misreading of the spec.
- **A generated Content Security Policy.** The API origin now appears in
  `connect-src`, so the policy is built from the same configured value the
  client reads. A hand-maintained meta tag would have drifted the first time
  either moved, producing a site that silently could not reach its own backend.
- **A weekly digest that sends even in a quiet week**, because a digest which
  only arrives when something happened is indistinguishable from one that has
  quietly broken.
- Installable-app manifest and icons — on iOS, web push only works for a site
  added to the Home Screen, so this is part of the feature rather than polish.

### Changed

- **README and SECURITY.md now describe a project with a backend.** Both stated
  "no server that receives anything", which stopped being true. Rule two of this
  project is that a claim must be true of the code; correcting the claim is the
  fix.
- Notification is triggered by a push to `main` that changes the published
  catalog, not by the sync job. A change that trips a sanity rule goes to a pull
  request first, so notifying from the sync job would have announced numbers
  that were still unmerged — and missed the ones a human reviewed and merged.
- `BASE_PATH` handling no longer treats an empty string as unset. GitHub Actions
  passes an undefined variable as `""`, which `??` does not catch, and which
  would have built every asset path relative to nothing.

### Security

- Push endpoints are restricted to the hosts that actually issue them. Without
  that allowlist the endpoint field is a server-side request forgery primitive:
  an attacker registers an internal URL and the worker POSTs to it, from
  Cloudflare's network, on every price change.
- Email link tokens are scoped to one purpose each. An unsubscribe link travels
  through forwards, archives and mail scanners; if it also authorized preference
  changes, every one of those copies would be a credential.
- `GET /v1/email/unsubscribe` asks rather than acts, because scanners prefetch
  links. One-click unsubscribe from a mail client is unaffected — RFC 8058 sends
  a POST.
- `/v1/notify` is authenticated by an HMAC over the exact body plus a timestamp,
  so a captured call is useless after five minutes and useless for any other
  payload.
- Deliveries are claimed by primary key before anything is sent, so two
  concurrent fan-outs cannot both notify the same subscriber.

## 0.2.0 - 2026-08-02

A pre-publication audit of `0.1.0` produced 29 findings. Twenty-seven were real
and are fixed here; one was a misreading of a vendor pricing table and is
documented rather than acted on; one is delivered in part with the remainder
named. The theme running through all of it: a calculator's failure mode is not
being late, it is being **confidently wrong**, so every place the code was more
certain than its evidence now says what it actually knows.

### Added

- **Long-context tiers.** OpenAI bills the entire request at 2× input and 1.5×
  output above 272K input tokens. Modelled per request rather than per
  conversation, so a long chat can cross the threshold partway through and the
  turns either side are priced differently — which is what actually happens.
- **Cache writes.** Both OpenAI and Anthropic charge 1.25× the input rate to
  write a cache entry. Counting only the cheaper reads reports a saving the
  invoice will not contain, so writes are billed and savings are reported net.
- **Scenario warnings.** A request that will not fit the model's context window,
  or a response past its output ceiling, is now flagged instead of being priced
  as though it would work.
- **A health manifest** at `public/data/sync-status.json`, written on every run
  whether it succeeded or not: attempted and succeeded timestamps, per-source
  status and revision, row counts and a catalog fingerprint. The UI reads it to
  show **prices last changed** and **sources last checked** as two separate
  facts.
- **Source links everywhere.** Every catalog row links to the vendor page its
  number came from; hand-verified rows carry `verifiedUrl` and a date.
- **An error boundary**, so a rendering failure shows an explanation and a way
  back rather than a white page.
- **`src/lib/contrast.test.ts`**, which reads `tokens.css` and fails the build if
  any accent, on any theme and canvas, drops below 4.5:1 on a surface it can
  appear on.
- **A bundle budget** (`npm run check:budget`): the initial payload must stay
  under 100 KB gzip and the tokenizer must remain a separate lazy chunk.
- `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and pull-request templates,
  Dependabot, and `.editorconfig`.

### Fixed

- **A permitted URL could blank the application.** `costPico` threw a
  `RangeError` above the safe-integer range, during render, with nothing to
  catch it — from parameters the URL decoder itself accepted. It now finishes in
  `BigInt` past that range, and pricing per turn keeps the arithmetic exact at
  the decoder's limits anyway.
- **Sharing a pasted prompt shared the wrong numbers.** The URL carried whatever
  the sliders last said while the screen showed the pasted counts, and the toast
  claimed it restored every input. Derived counts are now written back into the
  scenario, `px=` records which fields came from text, and the restored page says
  so. The prompt text still never enters a URL.
- **The sync diff compared two fields.** A run that changed a cache rate, a
  context window, a tokenizer or a review flag reported "no changes", and the
  workflow discarded the file it had just produced. Every field is now compared,
  split into price / metadata / review-state, with a content hash.
- **One bad fetch could have emptied the catalog.** A truncated upstream response
  would have removed most models as a _clean_ diff — committed to `main` and
  deployed without review. Nothing published is deleted now: a model missing
  upstream is kept and marked `stale`, and retirement is a deliberate edit.
- **Deployment did not depend on CI.** Both workflows started independently on a
  push, so a commit could deploy with failing tests. They now share one reusable
  verify workflow, and deploy publishes the artifact that workflow produced.
- **The headline "price spread" compared unlike things** — the priciest _output_
  rate over the cheapest _input_ rate. Both sides are now the blended rate, and
  both numbers are printed so the multiple can be checked.
- **Mobile had document-level horizontal overflow** from `min-width: auto` on
  flex and grid children. Zero overflow now from 320px up.
- **The value map was pointer-only.** Every point is a real focusable button with
  Enter/Space handling, and the catalog table can select a model directly.
- Focus is restored when the command palette closes; the guided tour no longer
  steals arrow keys from sliders and honors `prefers-reduced-motion` in
  JavaScript as well as CSS; `title`-only help is replaced with real disclosures.
- CSV export escapes properly and neutralises spreadsheet formulas.
- The initial commit's author metadata was rewritten to the public noreply
  identity before any remote existed.

### Changed

- **Caching is off by default**, and where a provider publishes no cached rate,
  cached tokens are billed at the **full** input rate rather than an invented 90%
  discount. The control moved out of a collapsed "Advanced" section onto the
  panel.
- **Unscored models are no longer plotted** on the value map at a default of 70.
  They are not plotted at all, and the caption says how many that is.
- **`gpt-5.6` is marked as the alias for `gpt-5.6-sol`** that OpenAI documents it
  to be, so one purchasable model is no longer presented as two.
- **Alert controls that did nothing are gone.** Browser push and email digest are
  described as planned; the email field that could not subscribe anyone was
  removed.
- The flagged-row copy now describes the merge rule the pipeline actually uses.
- Fonts are self-hosted, so the page makes **no third-party requests at all**; a
  CSP and referrer policy are declared, and production sourcemaps are off.
- Every GitHub Action is pinned to a commit SHA, with Dependabot to keep the
  pins current.
- Catalog schema bumped to **v2** (`cacheWrite`, `longContext`, `aliasOf`,
  `provenance.verifiedUrl`, `lastChanged`, `stale`), and validation deepened to
  enums, date formats, integer bounds and cross-field sanity.
- 242 tests, up from 120, with a regression test for every defect above.
  Coverage thresholds are enforced in CI at 90% on the engine and the pipeline.

### Known gaps

- No browser end-to-end suite, no automated accessibility pass, no
  visual-regression snapshots. The responsive and touch-target guarantees were
  verified by hand at 320, 360, 390, 430, 768, 1024 and 1280 px rather than by a
  test that keeps them true. Playwright plus axe is the next investment.
- Regional and data-residency premiums, fast/priority tiers, server-side tool
  fees and negotiated discounts are not modelled. The boundary is stated on
  screen, in the CSV export and in the README rather than left implicit.

## 0.1.0 - 2026-08-01

First working build.

### Added

- The cost engine: compounding conversation history, per-model tokenizers,
  promotional pricing windows, batch discounts, reasoning multipliers, and
  integer money arithmetic so the parts of a breakdown always sum to the total.
- The daily pricing pipeline: family-level capture patterns, an explicit trust
  ladder, cross-source disagreement flagging, and a public changelog.
- Four views — Estimate, Compare, Learn, Data & Alerts — with a guided tour, a
  command palette, light and dark themes, and a color-vision-validated chart
  palette.
- 120 tests across the engine, tokenizer, pipeline, palette and components.
