import type { SettingsView } from '@/lib/routes';

export const HELP_CATEGORIES = [
  { id: 'start', label: 'Getting started', summary: 'Understand PromptSpend and create a first estimate.' },
  { id: 'home', label: 'Home', summary: 'Your estimate, examples, saved work and watched models.' },
  { id: 'estimate', label: 'Estimate', summary: 'Price one model and see where the cost comes from.' },
  { id: 'compare', label: 'Compare', summary: 'Price the same work on up to four models.' },
  {
    id: 'receipt',
    label: 'PromptSpend It',
    summary: 'See roughly what a chat you already had cost.',
  },
  { id: 'data', label: 'Prices & alerts', summary: 'Every price, how it is checked, and email alerts.' },
  { id: 'learn', label: 'Learn', summary: 'Count tokens and read seven short lessons.' },
  {
    id: 'tools',
    label: 'Search & appearance',
    summary: 'Search, the guided tour, colors and accessibility.',
  },
  {
    id: 'privacy',
    label: 'Privacy & accuracy',
    summary: 'Know what stays private and what estimates include.',
  },
  {
    id: 'troubleshooting',
    label: 'Troubleshooting',
    summary: 'Fix problems with prices, alerts, sharing and display.',
  },
] as const;

export type HelpCategoryId = (typeof HELP_CATEGORIES)[number]['id'];
/** `data` is the Prices tab; the last five are pages behind the gear on Home. */
export type HelpDestination = 'home' | 'estimate' | 'compare' | 'receipt' | 'data' | 'learn' | SettingsView;

export interface HelpAction {
  destination: HelpDestination;
  label: string;
}

export interface HelpEntry {
  action?: HelpAction;
  answer: readonly string[];
  category: HelpCategoryId;
  id: string;
  keywords: readonly string[];
  question: string;
}

export const HELP_ENTRIES: readonly HelpEntry[] = [
  {
    id: 'start-app-purpose',
    category: 'start',
    question: 'What does PromptSpend calculate?',
    answer: [
      'PromptSpend works out what an AI model’s API will cost. You describe one typical conversation, how many turns it has and how many happen a day, and it uses each company’s published prices.',
      'It is for planning, not a bill. Tool charges, regional prices, taxes, discounts you have agreed and use you did not describe can all change what you pay.',
    ],
    keywords: ['purpose', 'calculator', 'llm', 'api', 'cost', 'invoice', 'bill'],
    action: { destination: 'estimate', label: 'Create an estimate' },
  },
  {
    id: 'start-pages',
    category: 'start',
    question: 'What is each tab for?',
    answer: [
      'Home shows the estimate you are working on, cheaper options, what you saved and the models you watch. Estimate prices one model in detail. Compare prices the same work on up to four models.',
      'Prices lists every model with its price and where it comes from. Learn has this help and short lessons. PromptSpend It, at the end of Home, prices a chat you already had. Settings is the gear on Home.',
    ],
    keywords: [
      'home versus estimate',
      'home vs estimate',
      'compare',
      'difference',
      'pages',
      'tabs',
      'prices',
      'settings',
    ],
    action: { destination: 'home', label: 'Open Home' },
  },
  {
    id: 'start-first-estimate',
    category: 'start',
    question: 'How do I create my first estimate?',
    answer: [
      'Open Estimate and choose a model. Type token counts for the system prompt, user message and response, or tap Paste text and paste real ones. Then set the turns and the conversations a day.',
      'The cost at the top changes as you type. Start with a typical conversation, then open What if…? to see what more traffic would do. An example on Home fills everything in for you.',
    ],
    keywords: ['first', 'begin', 'start', 'estimate', 'instructions', 'how to'],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'start-pricing-freshness',
    category: 'start',
    question: 'How current are the prices?',
    answer: [
      'The app gets the latest prices each time it opens and says when they were last checked and last changed.',
      'Without a connection it uses the last prices saved on this device. Once they are more than a day old, a line at the top of every screen says when they were last checked, and shared cards carry that date too.',
    ],
    keywords: ['fresh', 'current', 'updated', 'pricing date', 'offline', 'cache', 'stale'],
    action: { destination: 'checks', label: 'How prices are checked' },
  },
  {
    id: 'start-actual-bill',
    category: 'start',
    question: 'Why could my provider bill differ from the estimate?',
    answer: [
      'PromptSpend uses published standard-tier list prices and the workload you enter. Actual tokenization, retries, context growth, tool use, regional or priority premiums, taxes, and provider-specific rounding can change real usage.',
      'Negotiated enterprise discounts and charges that are not published as token rates are outside the estimate. Validate a representative production trace before making a purchasing decision.',
    ],
    keywords: ['actual bill', 'different', 'invoice', 'accuracy', 'tax', 'regional', 'tool fee'],
  },
  {
    id: 'start-account',
    category: 'start',
    question: 'Do I need a PromptSpend account?',
    answer: [
      'No. The app does not require a PromptSpend account. Your scenarios, watchlist, prompt-entry preferences, and appearance choices stay on your device.',
      'Email price alerts are optional and separately use the email address and preferences you provide to the alert service.',
    ],
    keywords: ['account', 'login', 'sign in', 'registration', 'local'],
  },
  {
    id: 'start-app-website',
    category: 'start',
    question: 'How does the app relate to promptspend.com?',
    answer: [
      'The app and the website use the same prices and the same sums. The app adds saved estimates, a list of models to watch, and sharing from your phone or tablet.',
      'Tools for developers, the privacy policy and support pages are on the PromptSpend websites. Settings links to them.',
    ],
    keywords: ['website', 'mobile', 'same', 'promptspend.com', 'native'],
  },
  {
    id: 'home-overview',
    category: 'home',
    question: 'How do I use Home?',
    answer: [
      'The card at the top is the estimate you are working on: the model, the traffic, the cost a month and the cost of one conversation. Edit estimate opens it. Save and Share are beside it.',
      'Below it are cheaper ways to do the same work, examples to start from, your saved estimates and the models you watch.',
    ],
    keywords: ['home', 'cost brief', 'dashboard', 'overview', 'active scenario'],
    action: { destination: 'home', label: 'Open Home' },
  },
  {
    id: 'home-active-scenario',
    category: 'home',
    question: 'Which estimate does Home show?',
    answer: [
      'The one you are working on in Estimate, whether or not you saved it. Change a number there and Home changes too.',
      'Edit estimate takes you to the numbers. It does not make a copy.',
    ],
    keywords: ['active', 'scenario', 'current', 'open estimate'],
    action: { destination: 'estimate', label: 'Edit the estimate' },
  },
  {
    id: 'home-presets',
    category: 'home',
    question: 'What do the examples do?',
    answer: [
      'An example fills in Estimate with typical numbers for one kind of product, such as customer support or coding. It replaces the numbers that were there.',
      'Check every number against your own work before relying on the cost. An example is a starting point, not a measurement.',
    ],
    keywords: ['preset', 'template', 'support assistant', 'start fast', 'workload'],
    action: { destination: 'home', label: 'See the examples' },
  },
  {
    id: 'home-save-scenario',
    category: 'home',
    question: 'How do I save an estimate?',
    answer: [
      'Tap the bookmark at the top of Estimate, or Save on Home. It gets a name from the model and the traffic; tap Rename on the message that appears to choose your own.',
      'It keeps the models, token counts, traffic and options. Text you pasted is never kept, only how many tokens it came to.',
    ],
    keywords: ['save', 'scenario', 'name', 'stored', 'prompt text'],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'home-saved-actions',
    category: 'home',
    question: 'How do I restore, rename, duplicate, or delete saved work?',
    answer: [
      'Tap a saved estimate on Home to open it. Tap the three dots beside it, or hold it, to rename, duplicate or delete it.',
      'After a delete, a message with Undo appears at the bottom of the screen. If prices have moved since you saved it, the old cost is shown under the new one.',
    ],
    keywords: ['restore', 'rename', 'duplicate', 'copy', 'delete', 'undo', 'saved'],
    action: { destination: 'home', label: 'Open saved estimates' },
  },
  {
    id: 'home-watchlist',
    category: 'home',
    question: 'How do I watch a model’s price?',
    answer: [
      'Tap the bookmark beside any model in Prices, in its details or on the Home card. Watched models are listed on Home and at the top of Prices.',
      'The list stays on this device and sends nothing. For an email when a price changes, set up Price alerts in Settings.',
    ],
    keywords: ['watch', 'follow', 'favorite', 'bookmark', 'watchlist', 'model'],
    action: { destination: 'data', label: 'See every price' },
  },
  {
    id: 'home-savings',
    category: 'home',
    question: 'How are the cheaper options chosen?',
    answer: [
      'Under your cost, Home shows the two biggest savings from the list on Estimate. It can be another model from the same company, the cheapest you are comparing, or a change to how you send the work. A model that would only be cheaper until an intro price ends is left out.',
      'It looks at cost only. A cheaper model can be weaker, so try your own prompts on it before you switch.',
    ],
    keywords: ['savings', 'opportunity', 'recommendation', 'cheaper', 'quality'],
    action: { destination: 'estimate', label: 'See ways to cut this cost' },
  },
  {
    id: 'estimate-overview',
    category: 'estimate',
    question: 'How do I use the Estimate page?',
    answer: [
      'The cost at the top stays in view while you work down the page: the model, one conversation, your traffic, then options. Tap the cost to see it by day, year and user, and the math behind it.',
      'Below the options are ways to cut the cost and What if…?, for trying other numbers without changing yours.',
    ],
    keywords: ['estimate page', 'overview', 'instructions', 'calculation'],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'estimate-model-country',
    category: 'estimate',
    question: 'How do I choose a model or filter by country?',
    answer: [
      'Tap the model on Estimate and search by model, company or country. The list starts with the cheapest for your work; tap Company or Newest to order it another way, or Country to see only some countries.',
      'Your model stays chosen until you tap another one, even when a search or a country hides it.',
    ],
    keywords: ['model picker', 'country', 'filter', 'provider', 'search', 'multiple'],
    action: { destination: 'estimate', label: 'Choose a model' },
  },
  {
    id: 'estimate-paste-tokens',
    category: 'estimate',
    question: 'Should I paste a prompt or enter token counts?',
    answer: [
      'Paste text when you have a real prompt or reply. The tokens are counted on this device for the model you chose, as you type.',
      'Type counts when a usage report already gives you the numbers. The switch on the conversation card changes all three boxes at once.',
      'In another app, select some text, tap Share and choose PromptSpend. It opens here as the user message. Like pasted text, it is counted on this device, never sent and never saved.',
    ],
    keywords: [
      'paste',
      'share',
      'another app',
      'prompt',
      'token count',
      'characters',
      'input mode',
      'measured',
    ],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'estimate-message-types',
    category: 'estimate',
    question: 'What belongs in system prompt, user message, and model response?',
    answer: [
      'System prompt is the instruction or context sent with each request. User message is one representative new request. Model response is the typical amount of generated output.',
      'Use representative production samples. Do not paste confidential or regulated information even though PromptSpend processes the text locally.',
    ],
    keywords: ['system prompt', 'user message', 'response', 'output', 'sample'],
  },
  {
    id: 'estimate-token-accuracy',
    category: 'estimate',
    question: 'How accurate are pasted-text token estimates?',
    answer: [
      'For OpenAI models the text is counted on your device with their own tokenizer and marked “exact”. Other companies do not publish theirs, so those counts are estimates and say so. Either way, a real request also bills message wrappers, tool definitions, and images.',
      'For a final budget or procurement decision, replace estimates with measured usage from a representative provider request when possible.',
    ],
    keywords: ['tokenizer', 'accurate', 'approximately', 'estimate', 'measured usage'],
    action: { destination: 'learn', label: 'Try the Token Lab' },
  },
  {
    id: 'estimate-turns',
    category: 'estimate',
    question: 'Why do turns increase conversation cost?',
    answer: [
      'A turn is one back-and-forth exchange. In a continuing conversation, prior messages are commonly sent again as context, so input grows as the conversation progresses.',
      'Enter the typical complete conversation length, not the number of users or daily conversations. Those scale values are entered separately.',
    ],
    keywords: ['turns', 'conversation history', 'compound', 'back and forth', 'context'],
  },
  {
    id: 'estimate-cache',
    category: 'estimate',
    question: 'When should I enable prompt caching?',
    answer: [
      'Open Options on Estimate and answer two questions. “Reuse the conversation so far?” means each turn reads the earlier ones at the lower cached price. “Is the system prompt shared across conversations?” means it is already cached when a new one starts, if one starts every few minutes.',
      'Both are off until you turn them on. The cost then counts what each company charges to save to the cache as well as to read from it, and leaves out requests too short for that model to cache.',
    ],
    keywords: ['cache', 'cached input', 'hit rate', 'repeated prompt', 'write rate'],
  },
  {
    id: 'estimate-batch',
    category: 'estimate',
    question: 'What does batch pricing do?',
    answer: [
      'Batch pricing applies a provider’s published batch multiplier when the selected model supports it. Models without a published batch rate remain at their normal price.',
      'Use it only for asynchronous workloads that can tolerate the provider’s batch timing and operational constraints.',
    ],
    keywords: ['batch', 'discount', 'asynchronous', 'multiplier'],
  },
  {
    id: 'estimate-reasoning',
    category: 'estimate',
    question: 'What is the reasoning-token multiplier?',
    answer: [
      'The reasoning multiplier lets you model hidden or additional reasoning tokens billed at the output rate. Leave it at 1× unless provider usage reports show that your workload incurs additional billed reasoning.',
      'This is a workload assumption, not a model-quality score.',
    ],
    keywords: ['reasoning', 'hidden tokens', 'multiplier', 'thinking tokens'],
  },
  {
    id: 'estimate-scale',
    category: 'estimate',
    question: 'What should I enter for conversations per day?',
    answer: [
      'Enter how many whole conversations happen on a typical day. A conversation can have several turns, so do not multiply by the turns yourself.',
      'Use What if…? to try a busier or quieter day rather than guessing at one number.',
    ],
    keywords: ['conversations per day', 'volume', 'scale', 'requests', 'daily'],
  },
  {
    id: 'estimate-users-revenue',
    category: 'estimate',
    question: 'How are monthly users and revenue used?',
    answer: [
      'Monthly active users divide the estimated monthly cost into a per-user figure. Revenue per user lets PromptSpend show cost as a share of monthly user revenue.',
      'These fields do not change the provider token bill itself; they add unit-economics context to the same workload.',
    ],
    keywords: ['monthly active users', 'mau', 'revenue', 'per user', 'unit economics'],
  },
  {
    id: 'estimate-results',
    category: 'estimate',
    question: 'How are per-conversation, daily, monthly, and annual costs related?',
    answer: [
      'The cost of one conversation comes from the model, the tokens, the turns and the options. A day is that times the conversations a day.',
      'A month is 30 days, unless you change it in Options, and a year is twelve of those, with the regular price from the day an intro price ends. Tap the cost on Estimate to see each part of the sum.',
    ],
    keywords: ['per conversation', 'per day', 'per month', 'per year', 'annual', 'calculation'],
  },
  {
    id: 'estimate-sensitivity',
    category: 'estimate',
    question: 'How do I use What if…?',
    answer: [
      'Open What if…? on Estimate to try more traffic, longer answers or more turns. It shows the cost with those numbers beside the cost now.',
      'Nothing changes until you tap Use these numbers. Start over puts them back.',
    ],
    keywords: ['sensitivity', 'what if', 'growth', 'scenario', 'preview'],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'estimate-playbook',
    category: 'estimate',
    question: 'How do I use the ways to cut a cost?',
    answer: [
      'Estimate lists changes that would lower this cost, with the biggest saving first. Each amount is for that change on its own. Try it changes your estimate, and you can change it back.',
      'A cheaper model is only a lead on cost. Try your own prompts on it before you switch.',
    ],
    keywords: ['savings playbook', 'apply', 'lever', 'optimize', 'reduce cost'],
    action: { destination: 'estimate', label: 'Open Estimate' },
  },
  {
    id: 'estimate-save-share',
    category: 'estimate',
    question: 'How do I save, share, or export an estimate?',
    answer: [
      'The bookmark at the top of Estimate saves it on this device. The share button offers a picture of the cost, a link that opens the same estimate, plain text, or a spreadsheet file.',
      'Text you pasted is never in any of them. Look at the preview before you send it.',
    ],
    keywords: ['save', 'share', 'email', 'messenger', 'export', 'receipt', 'pdf', 'csv'],
    action: { destination: 'estimate', label: 'Open Estimate actions' },
  },
  {
    id: 'compare-overview',
    category: 'compare',
    question: 'How do I compare models fairly?',
    answer: [
      'Choose up to four models. Compare prices the same conversation, traffic and options on each, cheapest first. Change the conversation on Estimate and it changes here too.',
      'It compares price only. It does not say the models are equally good, fast or safe.',
    ],
    keywords: ['compare', 'fair', 'same workload', 'models', 'four'],
    action: { destination: 'compare', label: 'Open Compare' },
  },
  {
    id: 'compare-select',
    category: 'compare',
    question: 'How do I select up to four models?',
    answer: [
      'Tap Change models, then tap a model to add it or tap a chosen one to take it out. Search by model, company or country.',
      'Four is the most at once. With four chosen, tap a fifth and pick which one it replaces.',
    ],
    keywords: ['select', 'add', 'remove', 'four models', 'model picker', 'replace'],
    action: { destination: 'compare', label: 'Choose comparison models' },
  },
  {
    id: 'compare-workload',
    category: 'compare',
    question: 'Does Compare use the same workload for every model?',
    answer: [
      'Yes. Token estimates may differ by tokenizer when you use pasted text, but the source text and every other assumption remain identical.',
      'When you enter measured token counts manually, those same counts are applied to every selected model.',
    ],
    keywords: ['same', 'identical', 'workload', 'tokenizer', 'fair comparison'],
  },
  {
    id: 'compare-ranking',
    category: 'compare',
    question: 'How do I read the comparison ranking and price difference?',
    answer: [
      'Models are listed from the lowest cost a month to the highest, with a bar for each. Every other model says how much more it costs than the cheapest.',
      'The order is for this work at these prices. Other tokens, options or traffic can change it.',
    ],
    keywords: ['ranking', 'lowest', 'delta', 'difference', 'cheapest', 'monthly'],
  },
  {
    id: 'compare-country',
    category: 'compare',
    question: 'How do I see models from one country?',
    answer: [
      'In the model list and on Prices, tap Country and choose one or more. It works together with the search.',
      'Models you already chose stay chosen, even when the list no longer shows them.',
    ],
    keywords: ['country filter', 'compare', 'provider country', 'hidden selection'],
  },
  {
    id: 'compare-value-map',
    category: 'compare',
    question: 'What does the Value map show?',
    answer: [
      'The Value map at the end of Prices puts each model’s price against a rough score for how capable it is. The score is our own guide, not a test result.',
      'Models with no score are left out of the map but are all in the list above it.',
    ],
    keywords: ['value map', 'capability', 'blended rate', 'score', 'catalog'],
    action: { destination: 'data', label: 'Open Prices' },
  },
  {
    id: 'compare-quality',
    category: 'compare',
    question: 'Does the cheapest model automatically provide the best value?',
    answer: [
      'No. Price is one decision input. A lower-cost model may differ in response quality, latency, reliability, safety behavior, context limits, multimodal support, or tool use.',
      'Use PromptSpend to identify where the financial difference is material, then run a workload-specific evaluation before switching.',
    ],
    keywords: ['cheapest', 'best value', 'quality', 'benchmark', 'switch'],
  },
  {
    id: 'compare-share',
    category: 'compare',
    question: 'How do I share a model comparison?',
    answer: [
      'Tap the share button at the top of Compare for a picture, a link, plain text or a spreadsheet file. Each has the models, the shared conversation, the costs and the date of the prices.',
      'Text you pasted is never included. Look at the preview before you send it.',
    ],
    keywords: ['share comparison', 'email', 'message', 'messenger', 'privacy'],
    action: { destination: 'compare', label: 'Open Compare' },
  },
  {
    id: 'receipt-overview',
    category: 'receipt',
    question: 'What is PromptSpend It?',
    answer: [
      'PromptSpend It shows roughly what an AI chat you already had cost. Estimate and Compare are for work you have not built yet.',
      'You paste a message into the chat. The AI adds up what it can see, and replies with a short receipt that this app reads.',
    ],
    keywords: ['receipt', 'conversation audit', 'past chat', 'finished chat', 'difference'],
    action: { destination: 'receipt', label: 'Open PromptSpend It' },
  },
  {
    id: 'receipt-steps',
    category: 'receipt',
    question: 'How do I price a chat I already had?',
    answer: [
      'Open PromptSpend It and tap Copy message. Go back to the chat and send it as your next message.',
      'Copy the whole reply, come back and tap Paste reply. Correct a detail if you know better, then share the picture or the text.',
    ],
    keywords: ['receipt instructions', 'copy', 'paste', 'json', 'audit conversation', 'steps'],
    action: { destination: 'receipt', label: 'Price a chat' },
  },
  {
    id: 'receipt-privacy',
    category: 'receipt',
    question: 'Does PromptSpend upload or save my chat?',
    answer: [
      'No. This app does not connect to your AI account and never sees the chat. The reply you paste is read on this device, is not saved, and is gone when you leave the screen.',
      'The message asks the AI to count only the messages you and it can both see. It leaves out hidden instructions, tools, secrets and the message itself.',
    ],
    keywords: ['receipt privacy', 'upload', 'save', 'clipboard', 'chat history', 'account'],
    action: { destination: 'receipt', label: 'Open PromptSpend It' },
  },
  {
    id: 'receipt-unknowns',
    category: 'receipt',
    question: 'Why does it say the AI could not tell?',
    answer: [
      'A chat app does not always say which model it used. When the AI cannot tell, PromptSpend says so and never guesses.',
      'If the AI cannot look up current PromptSpend prices, it leaves the cost out. If you know the model or the cost, tap Correct a detail.',
    ],
    keywords: ['unknown model', 'ambiguous', 'pricing unavailable', 'range', 'receipt limitation'],
    action: { destination: 'receipt', label: 'Open PromptSpend It' },
  },
  {
    id: 'receipt-share',
    category: 'receipt',
    question: 'What can I share from PromptSpend It?',
    answer: [
      'Once a reply is read you can share a picture or plain text through the apps on your device.',
      'It holds the totals and the name the AI gave the chat, never the chat itself. Look at it before you send it.',
    ],
    keywords: ['receipt share', 'png', 'image', 'text', 'email', 'messenger'],
    action: { destination: 'receipt', label: 'Open PromptSpend It' },
  },
  {
    id: 'data-overview',
    category: 'data',
    question: 'What is on the Prices tab?',
    answer: [
      'Every text model with its price for a million tokens in and out. Images and Video are on the switch at the top. Tap a model for where its price comes from and what it has done.',
      'Tap the bell for price alerts by email. Watched models come first in the list.',
    ],
    keywords: ['prices', 'data and alerts', 'overview', 'evidence', 'provenance', 'alerts'],
    action: { destination: 'data', label: 'Open Prices' },
  },
  {
    id: 'data-pipeline',
    category: 'data',
    question: 'When were prices last checked?',
    answer: [
      'How prices are checked, in Settings, shows the last full check, the last price change and how many models come from each kind of source.',
      'When a check goes wrong nothing is published, and the page says so. The app keeps the last prices that passed.',
    ],
    keywords: ['pipeline', 'health', 'sync', 'last run', 'degraded', 'models tracked'],
    action: { destination: 'checks', label: 'How prices are checked' },
  },
  {
    id: 'data-trust',
    category: 'data',
    question: 'How does PromptSpend check a price?',
    answer: [
      'The company’s own page wins over everything. A public price list fills in the rest every day, and a second list is there to compare. Safety checks stop odd prices, big jumps and missing models before they are published.',
      'When the lists disagree the model is marked for a closer look. The price is not quietly changed.',
    ],
    keywords: ['trust ladder', 'vendor', 'litellm', 'openrouter', 'sanity gate', 'source'],
    action: { destination: 'checks', label: 'How prices are checked' },
  },
  {
    id: 'data-flagged',
    category: 'data',
    question: 'What does “our sources disagree” mean?',
    answer: [
      'Two of our sources give different prices for that model. We keep showing the price from our main source while someone looks at it.',
      'Settings, How prices are checked, lists them with a note on each. Treat those costs with more care until it is settled.',
    ],
    keywords: ['flagged', 'review', 'disagreement', 'warning', 'price source'],
    action: { destination: 'checks', label: 'See which ones' },
  },
  {
    id: 'data-start-alerts',
    category: 'data',
    question: 'How do I create an email price alert?',
    answer: [
      'Open Price alerts in Settings, or tap the bell on Prices. Choose Start alerts, enter your email address, choose how often and which models, then pass the short check that you are a person.',
      'PromptSpend sends an email to confirm. Alerts start only after you confirm, so nobody can sign up your address for you.',
    ],
    keywords: ['create alert', 'start alerts', 'email', 'confirmation', 'subscribe'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'data-alert-options',
    category: 'data',
    question: 'Which alert cadence and model scope should I choose?',
    answer: [
      'Weekly brief summarizes pricing activity on a regular schedule. As prices change is intended for more immediate price-change notifications.',
      'Every model follows all text, image and video models. Only selected models limits alerts to the ones you choose, up to 40; search by name, or type “image” or “video”, and use the country filter to narrow the list.',
    ],
    keywords: ['weekly', 'instant', 'cadence', 'every model', 'selected models', 'scope'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'data-manage-code',
    category: 'data',
    question: 'Why do I need a six-digit code to manage alerts?',
    answer: [
      'PromptSpend has no user accounts or passwords. The short-lived, one-time code sent to the subscribed email address proves that you control it before preferences are displayed or changed.',
      'Enter the complete code within its validity period. Request a new code if it expires or has already been used.',
    ],
    keywords: ['six digit', 'code', 'manage alerts', 'password', 'expires', 'one time'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'data-update-stop',
    category: 'data',
    question: 'How do I update preferences or stop alerts?',
    answer: [
      'Choose Manage alerts, verify the subscribed address with its emailed code, change cadence or model scope, and save.',
      'Stop alerts and delete my address removes the subscription. Confirmed emails also include a one-click unsubscribe path.',
    ],
    keywords: ['update alert', 'unsubscribe', 'stop alerts', 'delete email', 'preferences'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'data-native-push',
    category: 'data',
    question: 'Can the app send notifications?',
    answer: [
      'Not yet. Email alerts cover the same price changes, and they are free.',
      'The app does not ask to send you notifications, because it has none to send.',
    ],
    keywords: ['push', 'notification', 'apns', 'fcm', 'permission', 'not available'],
    action: { destination: 'alerts', label: 'Set up email alerts' },
  },
  {
    id: 'data-integrations',
    category: 'data',
    question: 'Where can I use PromptSpend outside the app?',
    answer: [
      'Settings, For developers, links to the free pricing API, the MCP server for AI coding tools, the VS Code and Open VSX extensions, the source code and a feed of price changes.',
      'They use the same prices as the app. Each has its own instructions on its own page.',
    ],
    keywords: ['api', 'mcp', 'vscode', 'cursor', 'windsurf', 'open vsx', 'feed', 'integration'],
    action: { destination: 'developers', label: 'Open For developers' },
  },
  {
    id: 'data-missing-model',
    category: 'data',
    question: 'How do I request a missing model or report pricing evidence?',
    answer: [
      'Tap Ask for a missing model in Settings to open the public request form. Give the model’s official name and, if you can, the company’s own pricing page.',
      'The form is public. Do not put passwords, private contracts, customer data or prompts in it.',
    ],
    keywords: ['missing model', 'request', 'incorrect price', 'github issue', 'evidence'],
    action: { destination: 'settings', label: 'Open Settings' },
  },
  {
    id: 'learn-overview',
    category: 'learn',
    question: 'What is the Learn page for?',
    answer: [
      'Learn has this help, a place to see how different models count the same text, and seven short lessons about what makes an AI bill go up or down.',
      'Use the help to find out how the app works, and the lessons to understand why the cost moves.',
    ],
    keywords: ['learn', 'lessons', 'help center', 'faq', 'education'],
    action: { destination: 'learn', label: 'Open Learn' },
  },
  {
    id: 'learn-token-lab',
    category: 'learn',
    question: 'How do I use the Token Lab?',
    answer: [
      'Paste a representative text sample into the Token Lab. It shows the count for several tokenizer families, exact for OpenAI and approximate for the rest, so you can see why the same text does not have one universal token count.',
      'The sample is processed on the device and is not saved, logged, shared, or uploaded.',
    ],
    keywords: ['token lab', 'paste', 'tokenizer', 'same text', 'private'],
    action: { destination: 'learn', label: 'Open the Token Lab' },
  },
  {
    id: 'learn-lessons',
    category: 'learn',
    question: 'How do the seven lessons work?',
    answer: [
      'Each lesson introduces one cost concept, a number that demonstrates it, and a practical action. Tap a lesson to expand it and tap again to collapse it.',
      'The lessons are bundled with the app and remain available without a network connection.',
    ],
    keywords: ['seven lessons', 'expand', 'collapse', 'offline', 'course'],
    action: { destination: 'learn', label: 'Browse the lessons' },
  },
  {
    id: 'tools-search',
    category: 'tools',
    question: 'What can Search do?',
    answer: [
      'Search finds models, prices and help from any tab. It can open a model in Estimate, add it to Compare, watch its price, open a screen or start the guided tour.',
      'Type a model, a company or a question. If nothing matches, it suggests something broader.',
    ],
    keywords: ['search', 'command', 'model', 'natural question', 'no results'],
  },
  {
    id: 'tools-guide',
    category: 'tools',
    question: 'What is the Guided Tour for?',
    answer: [
      'The guided tour takes seven steps through Home, Estimate, Compare, PromptSpend It, Price alerts and Learn, and points at the part it is talking about.',
      'Start it from Learn or from Search as often as you like.',
    ],
    keywords: ['guide', 'guided tour', 'six steps', 'replay', 'highlight'],
  },
  {
    id: 'tools-appearance',
    category: 'tools',
    question: 'How do I change light mode, dark mode, or colors?',
    answer: [
      'Tap the gear on Home, then Appearance. Choose light, dark or the same as your device, an accent color, and the background.',
      'The choice stays on this device. Savings and warnings keep their own colors whichever you choose.',
    ],
    keywords: ['color', 'dark mode', 'light mode', 'system', 'accent', 'canvas', 'theme'],
    action: { destination: 'settings', label: 'Open Settings' },
  },
  {
    id: 'tools-accessibility',
    category: 'tools',
    question: 'Which accessibility features does PromptSpend support?',
    answer: [
      'The app provides labeled controls, meaningful reading order, text alternatives for status, large touch targets, Dynamic Type support, and reduced-motion behavior. It is designed for VoiceOver and TalkBack navigation.',
      'Pricing status, savings, warnings, and selections use text or icons in addition to color. Report any clipped, unreachable, or unlabeled control through support.',
    ],
    keywords: ['accessibility', 'voiceover', 'talkback', 'large text', 'dynamic type', 'reduce motion'],
    action: { destination: 'settings', label: 'Open support options' },
  },
  {
    id: 'tools-device-storage',
    category: 'tools',
    question: 'Which preferences are stored on my device?',
    answer: [
      'The active model choices, derived token counts, scale, pricing assumptions, explicitly saved scenarios, model watchlist, onboarding status, and appearance choices are stored locally so the current estimate can resume after reopening the app.',
      'Raw pasted prompt or response text is never persisted. If pasted text produced a token count, only that derived count and a private-text marker resume; paste the text again to recalculate it. Removing the app or clearing its storage can remove device-local work.',
    ],
    keywords: ['stored', 'device', 'preferences', 'local', 'uninstall', 'clear storage'],
  },
  {
    id: 'privacy-prompts',
    category: 'privacy',
    question: 'Does PromptSpend upload or save pasted prompts?',
    answer: [
      'No. Pasted text is token-estimated on the device and is not sent to PromptSpend, saved in scenarios, included in shared results, or written to analytics.',
      'The app shows no ads. Usage statistics (screen names, time in the app, and a few actions, never your text) go to Google Analytics with the advertising identifier, which on iPhone is used only if you allow tracking, and Meta learns when the app is opened and an alert sign-up is sent. If the app crashes, Google also gets a report of where in the code, never your text. Switch it all off in Settings, Privacy. On iPhone, Google’s code still registers a random installation ID with Google the first time the app opens, even with the switch off, which shows Google your phone’s IP address; we have not checked whether it does this on Android.',
      'You should still avoid pasting secrets or regulated information into any planning tool.',
    ],
    keywords: ['privacy', 'prompt', 'upload', 'save', 'analytics', 'tracking', 'secret'],
  },
  {
    id: 'privacy-alert-data',
    category: 'privacy',
    question: 'What information is stored for email alerts?',
    answer: [
      'The alert service stores the email address, selected model IDs, cadence, scope, and sign-up date needed to operate the subscription.',
      'It also stores a scrambled code from your connection at sign-up, as evidence that the request was real. That code is deleted from your record when you confirm your address, or with the whole record if you do not confirm within seven days.',
      'It does not need your name or prompt text. You can verify the address, change preferences, or stop alerts and delete the address in Settings, Price alerts.',
    ],
    keywords: ['email data', 'stored', 'alert privacy', 'consent', 'delete address'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'privacy-price-scope',
    category: 'privacy',
    question: 'Which pricing is included and excluded?',
    answer: [
      'PromptSpend focuses on published standard-tier global list prices in USD for the token categories represented in the catalog.',
      'Regional premiums, priority tiers, server-side tool fees, taxes, credits, minimum commitments, negotiated discounts, and unlisted contract terms are outside the estimate unless explicitly represented by a visible assumption.',
    ],
    keywords: ['scope', 'excluded', 'regional', 'priority', 'tool fee', 'discount', 'tax', 'usd'],
    action: { destination: 'checks', label: 'How prices are checked' },
  },
  {
    id: 'privacy-source-disagreement',
    category: 'privacy',
    question: 'What should I do if I believe a price is wrong?',
    answer: [
      'Tap the model on Prices to see when its price was checked and to open the company’s page. Make sure it is the same model, plan, region and kind of token.',
      'If it is still wrong, tell us from Settings with a link to the official page. We do not take a price without one.',
    ],
    keywords: ['wrong price', 'incorrect', 'report', 'source', 'verification'],
    action: { destination: 'data', label: 'Open Prices' },
  },
  {
    id: 'troubleshooting-catalog',
    category: 'troubleshooting',
    question: 'Why does it say it can’t get current prices?',
    answer: [
      'The app has no prices saved on this device and could not download any. Check your connection and tap Try again.',
      'After the first download it keeps the last prices. If you are offline for more than a day it still shows them, with “Prices last checked” and the date. Connect, then tap the round arrow beside that line.',
    ],
    keywords: ['paused', 'offline', 'catalog', 'network', 'refresh', 'stale'],
    action: { destination: 'estimate', label: 'Return to Estimate' },
  },
  {
    id: 'troubleshooting-model',
    category: 'troubleshooting',
    question: 'Why can’t I find a model?',
    answer: [
      'Clear the search and the country, then try the company’s name or part of the model’s name. On Prices, turn on Show older models for ones being retired or no longer listed.',
      'If it is not there, tap Ask for a missing model in Settings and give the company’s pricing page.',
    ],
    keywords: ['cannot find model', 'missing', 'filter', 'legacy', 'deprecated', 'search'],
    action: { destination: 'settings', label: 'Ask for a missing model' },
  },
  {
    id: 'troubleshooting-email-code',
    category: 'troubleshooting',
    question: 'What should I do if the alert-management code does not arrive?',
    answer: [
      'Confirm the spelling of the subscribed address and check spam or junk folders. Wait briefly before requesting another code; only the latest valid code should be used.',
      'For privacy, the app gives the same response whether or not an address has an active subscription. Contact support if delivery repeatedly fails.',
    ],
    keywords: ['code not arrive', 'email missing', 'spam', 'junk', 'manage alerts'],
    action: { destination: 'alerts', label: 'Open Price alerts' },
  },
  {
    id: 'troubleshooting-share',
    category: 'troubleshooting',
    question: 'Why is sharing or file export unavailable?',
    answer: [
      'The installed iOS and Android apps use the device share sheet. Available destinations depend on installed apps and device policy. Some file export behavior is not available in the web preview.',
      'If the share sheet does not open, close and reopen PromptSpend, confirm the target app is installed, and try a text share before a file export.',
    ],
    keywords: ['share unavailable', 'export', 'file', 'web preview', 'installed app'],
  },
  {
    id: 'troubleshooting-saved',
    category: 'troubleshooting',
    question: 'Why is saved work missing?',
    answer: [
      'Saved estimates and watched models live on this device only. They do not move between an iPhone, an iPad and an Android phone by themselves.',
      'Removing the app or clearing its storage deletes them. Export a file from Settings, Privacy first, then import it on the other device.',
    ],
    keywords: ['saved missing', 'sync', 'different device', 'reinstall', 'clear storage'],
    action: { destination: 'home', label: 'Check saved scenarios' },
  },
  {
    id: 'troubleshooting-display',
    category: 'troubleshooting',
    question: 'What should I do if text or controls are clipped?',
    answer: [
      'Record the device model, operating-system version, text-size or screen-zoom setting, orientation, app build number, and the page where the problem occurs. Include a screenshot that does not expose private information.',
      'Try rotating back to portrait and returning to the page. Do not permanently reduce accessibility text size as a workaround; report the layout problem through support.',
    ],
    keywords: ['clipped', 'cut off', 'display', 'layout', 'screen zoom', 'large text', 'orientation'],
    action: { destination: 'settings', label: 'Open support options' },
  },
  {
    id: 'troubleshooting-support',
    category: 'troubleshooting',
    question: 'How do I contact PromptSpend support?',
    answer: [
      'Open Settings and use Support and troubleshooting or Email support. Say which phone or tablet it is, its system version, the app version, what you did, what you expected and what happened. A screenshot helps.',
      'Never send passwords, codes, API keys, private prompts or account papers.',
    ],
    keywords: ['support', 'contact', 'email', 'bug report', 'qa'],
    action: { destination: 'settings', label: 'Open Settings' },
  },
] as const;

export const DEFAULT_HELP_ENTRY_ID = 'start-first-estimate';

const HELP_SEARCH_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'can',
  'do',
  'does',
  'for',
  'help',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'no',
  'of',
  'on',
  'or',
  'such',
  'the',
  'to',
  'what',
  'when',
  'where',
  'which',
  'why',
  'with',
]);

export function findHelpEntry(id: string | undefined): HelpEntry | undefined {
  if (!id) return undefined;
  return HELP_ENTRIES.find((entry) => entry.id === id);
}

export function searchHelpEntries(query: string, category: HelpCategoryId | 'all' = 'all'): HelpEntry[] {
  const candidates = HELP_ENTRIES.filter((entry) => category === 'all' || entry.category === category);
  const normalized = normalize(query);
  if (!normalized) return [...candidates];
  const terms = normalized.split(' ').filter((term) => term.length > 1 && !HELP_SEARCH_STOP_WORDS.has(term));
  if (terms.length === 0) return [];
  return candidates
    .map((entry) => ({ entry, score: helpScore(entry, normalized, terms) }))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.question.localeCompare(b.entry.question))
    .map((result) => result.entry);
}

export function helpSearchText(entry: HelpEntry): string {
  return [entry.question, ...entry.answer, ...entry.keywords].join(' ');
}

function helpScore(entry: HelpEntry, query: string, terms: readonly string[]): number {
  const question = normalize(entry.question);
  const keywords = normalize(entry.keywords.join(' '));
  const answer = normalize(entry.answer.join(' '));
  let score = 0;
  if (question === query) score += 200;
  if (question.startsWith(query)) score += 100;
  if (question.includes(query)) score += 70;
  if (keywords.includes(query)) score += 55;
  if (answer.includes(query)) score += 20;
  for (const term of terms) {
    if (question.includes(term)) score += 12;
    if (keywords.includes(term)) score += 8;
    if (answer.includes(term)) score += 2;
  }
  if (terms.length > 1 && terms.every((term) => `${question} ${keywords} ${answer}`.includes(term))) {
    score += 30;
  }
  return score;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
