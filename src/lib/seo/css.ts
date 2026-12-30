/**
 * The whole stylesheet for the generated pages, as one string.
 *
 * Without scripts, the theme is `prefers-color-scheme` alone. With them (since
 * 2026-10-24 every page carries the calculator's live header, from
 * `src/chrome/site-header.tsx`) a small blocking script sets `data-theme`,
 * `data-accent` and `data-canvas` from the visitor's saved choices before first
 * paint, and the site's token sheet - linked beside this one - takes over. So
 * the tokens below apply only while `data-theme` is absent: the page reads
 * completely either way, which is what a crawler and a reader with scripts off
 * get.
 *
 * The colors are lifted from `src/styles/tokens.css` so a visitor arriving
 * from Google and then clicking into the calculator does not appear to change
 * websites. They are duplicated rather than imported because the app's tokens
 * are compiled into a hashed bundle these pages deliberately do not load.
 */
export const PAGE_CSS = `:root { color-scheme: light dark; }
:root[data-theme='light'] { color-scheme: light; }
:root[data-theme='dark'] { color-scheme: dark; }
/* These tokens are the page's own, for a visitor with no scripts. Once the
 * theme script has set data-theme (it does so before first paint), the same
 * names come from the site's token sheet instead, which is what lets the
 * header's theme switch, accent and canvas pickers repaint the whole page. */
:root:not([data-theme]) {
  --bg: #ebeff5;
  --surface: #ffffff;
  --surface-2: #fafbfd;
  --ink: #15181d;
  --muted: #5f6b78;
  --border: #dce2eb;
  --accent: #2456e6;
  --accent-ink: #ffffff;
  --accent-soft: #e4eafc;
  --save: #0e7b43;
  --save-soft: #e3f0e8;
  --cost: #c62828;
  --warn: #9a5b08;
  --warn-soft: #f6ebd8;
  --spec-healthcare: #0b6a72;
  --spec-legal: #7a3d9e;
  --spec-life-sciences: #576710;
  --spec-cybersecurity: #a92d63;
  --shadow: 0 1px 2px rgb(21 24 29 / 5%), 0 6px 24px rgb(21 24 29 / 7%);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    --bg: #0b0e14;
    --surface: #121722;
    --surface-2: #1a2130;
    --ink: #e9ecf2;
    --muted: #93a0b4;
    --border: #27303f;
    --accent: #7c9dff;
    --accent-ink: #08122b;
    --accent-soft: rgb(124 157 255 / 15%);
    --save: #3ccb7f;
    --save-soft: rgb(51 166 100 / 14%);
    --cost: #f97066;
    --warn: #f5b849;
    --warn-soft: rgb(245 184 73 / 13%);
    --spec-healthcare: #4cc4cb;
    --spec-legal: #c49be6;
    --spec-life-sciences: #b3cb4c;
    --spec-cybersecurity: #f28dbd;
    --shadow: 0 1px 2px rgb(0 0 0 / 50%), 0 10px 30px rgb(0 0 0 / 40%);
  }
}
/* The calculator's three typefaces, named by the site's token sheet. That sheet
 * applies them whether or not scripts run; the stacks here are for a page whose
 * token sheet did not arrive. */
:root {
  --page-body: var(--font-body, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
  --page-display: var(--font-display, var(--page-body));
  --page-mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font: 16px/1.6 var(--page-body);
  -webkit-text-size-adjust: 100%;
}
/* The same 1280px frame and 24px gutter as the calculator's header and footer
 * (src/styles/app.css, footer.css), so moving between the calculator and these
 * pages does not change the page width. Long prose keeps its own measure below. */
.wrap { max-width: 1280px; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
@media (min-width: 641px) { .wrap { padding-left: 24px; padding-right: 24px; } }
a { color: var(--accent); }
a:hover { text-decoration: none; }
.skip {
  position: absolute; left: -9999px; top: 0; background: var(--surface);
  padding: 0.5rem 1rem; z-index: 2;
}
.skip:focus { left: 0; }
.crumbs { font-size: 0.85rem; color: var(--muted); padding: 0.75rem 0; }
.crumbs a { color: var(--muted); }
.crumbs span { padding: 0 0.35rem; }
h1, h2, h3 { font-family: var(--page-display); letter-spacing: -0.01em; }
code { font-family: var(--page-mono); }
h1 { font-size: clamp(1.6rem, 1.1rem + 2vw, 2.4rem); line-height: 1.15; margin: 0.5rem 0 0.35rem; }
h2 { font-size: 1.2rem; margin: 2.25rem 0 0.75rem; }
h3 { font-size: 1rem; margin: 0 0 0.25rem; }
.lede { color: var(--muted); margin: 0 0 1.5rem; font-size: 0.95rem; }
.card {
  background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
  padding: 1.1rem 1.25rem; box-shadow: var(--shadow); margin: 0 0 1rem;
}
.grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); }
.tablewrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table { border-collapse: collapse; width: 100%; font-size: 0.93rem; }
th, td { text-align: left; padding: 0.55rem 0.7rem; border-bottom: 1px solid var(--border); }
th { color: var(--muted); font-weight: 600; white-space: nowrap; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
td.num { font-family: var(--page-mono); }
td.num .unit, td.num .muted { font-family: var(--page-body); }
tbody tr:last-child td, tbody tr:last-child th { border-bottom: 0; }
.big { font-family: var(--page-display); font-size: 1.6rem; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
.unit { color: var(--muted); font-size: 0.85rem; }
.muted { color: var(--muted); }
.small { font-size: 0.85rem; }
/* Table captions. A class rather than a style attribute, because the policy on
 * these pages is style-src 'self' with no 'unsafe-inline' — an inline style
 * attribute would simply be dropped, and silently. */
caption.cap { text-align: left; padding-bottom: 0.5rem; }
.save { color: var(--save); }
.cost { color: var(--cost); }
.pill {
  display: inline-block; background: var(--accent-soft); color: var(--accent);
  border-radius: 999px; padding: 0.1rem 0.6rem; font-size: 0.78rem; font-weight: 600;
}
/* The marker beside a promotional rate — the same one the app draws, on the
 * same warn tokens. Its tooltip is a title attribute, which needs no script. */
.rate-promo {
  position: relative; display: inline-block; width: 0.8em; height: 0.8em; margin-left: 0.3em; padding: 0.1em;
  vertical-align: -0.12em; border-radius: 0.2em; background: var(--warn-soft); color: var(--warn);
  line-height: 0; cursor: help;
}
.rate-promo svg { display: block; width: 100%; height: 100%; }
.visually-hidden {
  position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
}
.note {
  background: var(--warn-soft); border-left: 3px solid var(--warn);
  padding: 0.6rem 0.85rem; border-radius: 0 8px 8px 0; font-size: 0.9rem; margin: 0.75rem 0 0;
}
/* Specialized models: the same group hues as the calculator (src/styles/tokens.css).
   0.75rem is the 12px phone floor tests/e2e/mobile.spec.ts enforces. */
.spec-badge {
  --spec: var(--muted);
  display: inline-block; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
  padding: 0.1rem 0.5rem; border-radius: 99px; color: var(--spec);
  background: color-mix(in srgb, var(--spec) 12%, transparent); vertical-align: 0.1em;
}
.spec-badge[data-specialty='healthcare'] { --spec: var(--spec-healthcare); }
.spec-badge[data-specialty='legal'] { --spec: var(--spec-legal); }
.spec-badge[data-specialty='life-sciences'] { --spec: var(--spec-life-sciences); }
.spec-badge[data-specialty='cybersecurity'] { --spec: var(--spec-cybersecurity); }
.spec-note { margin: 0 0 1rem; font-size: 0.95rem; }
.cta {
  display: inline-block; background: var(--accent); color: var(--accent-ink); text-decoration: none;
  padding: 0.6rem 1.1rem; border-radius: 8px; font-weight: 600;
}
.cta:hover { opacity: 0.92; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1.2rem; margin: 1rem 0 0.25rem; }
/* The model page's answer (2026-12-29): the price, one real bill, the way into
 * the calculator and where the price was read, all on a phone's first screen. */
.price-card { border-radius: 14px; padding: 22px; margin: 14px 0 12px; }
.price-card p { margin: 0; }
.price-card__figures { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.price-card__figure {
  display: block; font-family: var(--page-display); font-size: 36px; font-weight: 700; line-height: 1.1;
  letter-spacing: -0.02em; font-variant-numeric: tabular-nums;
}
.price-card__caption { display: block; margin-top: 4px; font-size: 14px; color: var(--muted); }
.price-card .price-card__note { margin-top: 14px; font-size: 14px; color: var(--warn); }
.price-card__bill { border-top: 1px solid var(--border); margin: 18px 0 14px; padding-top: 16px; }
.price-card__bill strong { white-space: nowrap; }
.price-card .price-card__basis { margin-top: 2px; font-size: 13px; color: var(--muted); }
.price-card .cta { display: block; margin-top: 14px; padding: 12px 16px; text-align: center; }
.price-card .price-card__source { font-size: 13px; color: var(--muted); }
.price-card__source a { display: inline-block; padding: 12px 0; margin: -12px 0; color: inherit; }
.tick { color: var(--save); font-weight: 700; }
.model-line { margin: 0 0 1rem; font-size: 14px; color: var(--muted); }
@media (min-width: 760px) {
  .price-card { display: grid; grid-template-columns: 1fr 1fr; column-gap: 32px; align-items: center; padding: 24px 28px; }
  .price-card__figures, .price-card .price-card__note, .price-card__source { grid-column: 1; }
  .price-card .price-card__source { margin-top: 14px; }
  .price-card__figure { font-size: 40px; }
  .price-card__bill {
    grid-column: 2; grid-row: 1 / span 4; margin: 0; padding: 0 0 0 32px; border-top: 0;
    border-left: 1px solid var(--border);
  }
}
ul.ways { list-style: none; margin: 0.25rem 0 0.6rem; padding: 0; font-size: 0.88rem; }
.ways li { padding: 0.15rem 0; }
/* A comparison page's answer: the verdict, then the two models side by side. */
.pair-verdict { border-left: 3px solid var(--accent); border-radius: 4px 14px 14px 4px; padding: 16px 18px; margin: 14px 0 12px; }
.pair-verdict p { margin: 0; }
.pair-verdict .pair-verdict__label {
  font-family: var(--page-mono); font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted);
}
.pair-verdict .pair-verdict__text { margin-top: 6px; font-size: 18px; line-height: 1.4; max-width: 52rem; }
ul.pair { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pair li { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 14px; min-width: 0; }
.pair h2 { margin: 0 0 6px; font-family: var(--page-body); font-size: 15px; font-weight: 600; letter-spacing: 0; line-height: 1.35; }
.pair h2 a { color: var(--ink); text-decoration: none; }
.pair h2 a:hover { text-decoration: underline; }
.pair p { margin: 0; }
.pair__rate { font-family: var(--page-mono); font-size: 15px; font-variant-numeric: tabular-nums; }
.pair__rate span { color: var(--muted); font-size: 13px; }
.pair .pair__label {
  display: inline-block; margin-top: 8px; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;
  background: color-mix(in srgb, var(--muted) 8%, transparent); color: var(--muted);
}
.pair .pair__label[data-tone='good'] { background: var(--save-soft); color: var(--save); }
.pair .pair__label[data-tone='retired'] { background: var(--warn-soft); color: var(--warn); }
.pair__unit { margin: 6px 0 0; }
.pair__unit + .actions { margin-top: 14px; }
.pair__unit + .actions + .lede { margin: 0.75rem 0 0; }
/* The two monthly bills, and the switch between them. */
.bills th .unit { display: block; font-weight: 400; }
.bills__gap { color: var(--muted); }
td.num.bills__gap { font-family: var(--page-body); }
.switch { display: inline-flex; gap: 4px; margin: 0 0 12px; padding: 3px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface-2); }
.switch label { position: relative; display: block; }
.switch input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.switch span { display: flex; align-items: center; min-height: 38px; padding: 0 14px; border-radius: 7px; font-size: 14px; font-weight: 600; color: var(--muted); }
.switch input:checked + span { background: var(--accent); color: var(--accent-ink); }
.switch input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 2px; }
.bill-switch:has([value='list']:checked) [data-basis='cache'],
.bill-switch:has([value='cache']:checked) [data-basis='list'] { display: none; }
/* Without :has() nothing could be switched, so both tables show, each with its caption. */
@supports not selector(:has(*)) { .switch { display: none; } .bills + .bills { margin-top: 1.5rem; } }
.show-all { display: none; }
.tag-promo {
  display: inline-block; padding: 0 0.5rem; border-radius: 999px; background: var(--warn-soft); color: var(--warn);
  font-family: var(--page-mono); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em;
}
.rows .r-note { font-size: 0.85rem; color: var(--muted); }
.traits, .checked { white-space: nowrap; }
.r-note .checked a { color: inherit; }
/* On a phone a price table is a list of rows: the name and the figure that
 * decides on one line, the rest beneath. The table is the same table; the
 * roles withTableRoles() adds keep it one for a screen reader. */
@media (max-width: 639px) {
  .rows, .rows tbody, .rates, .rates tbody, .bills tbody { display: block; }
  .rows caption, .rates caption, .bills caption { display: block; }
  .rows thead, .rates thead {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  .rows tr {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; row-gap: 3px; align-items: baseline;
    padding: 12px 0; border-bottom: 1px solid var(--border);
  }
  .rows tbody tr:last-child, .rates tbody tr:last-child, .bills tbody tr:last-child { border-bottom: 0; }
  .rows td, .rows th, .rates td, .rates th, .bills td, .bills th {
    display: block; width: auto; padding: 0; border: 0; white-space: normal; text-align: left;
  }
  /* The name and the figure share the whole first line, so the columns the
   * second line needs cannot squeeze a long name. */
  .rows .r-name { grid-area: 1 / 1 / 2 / -1; padding-right: 122px; font-size: 16px; font-weight: 600; line-height: 1.35; color: var(--ink); }
  .rows .r-name a { color: var(--ink); text-decoration: none; }
  /* The whole row opens the model; its other links stay on top of that. */
  .rows tr { position: relative; }
  .rows .r-name a::after { content: ''; position: absolute; inset: 0; }
  .rows td:not(.r-name) a { position: relative; z-index: 1; }
  .rows .r-main { grid-area: 1 / 1 / 2 / -1; justify-self: end; font-size: 17px; font-weight: 700; text-align: right; white-space: nowrap; }
  .rows .r-month::after { content: '/mo'; color: var(--muted); font-size: 12px; font-weight: 400; }
  .rows .r-less::after { content: ' less'; font-family: var(--page-body); font-size: 12px; font-weight: 400; }
  .rows .r-models::after { content: ' models'; color: var(--muted); font-family: var(--page-body); font-size: 12px; font-weight: 400; }
  .rows .r-sub, .rows .r-sub2, .rows .r-in, .rows .r-out, .rows .r-was, .rows .r-now {
    grid-row: 2; font-size: 12px; color: var(--muted);
  }
  .rows .r-sub { grid-column: 1; }
  .rows .r-sub.r-context { grid-column: 1 / 3; }
  .rows .r-sub2 { grid-column: 2; }
  .rows .r-sub, .rows .r-sub2 { font-family: var(--page-body); font-size: 13px; }
  .rows .r-sub a { color: inherit; text-decoration: none; }
  /* The vendor's link and the source link under it: 24px each to press, without
   * touching, and without making the row any taller. */
  .rows .r-sub a { padding-block: 5px 2px; }
  .rows .r-note a, .rows .r-note2 a { padding-block: 3px 6px; }
  .rows .r-sub2::before { content: '\\00a0·\\00a0'; }
  .rows .r-context::after { content: ' context'; }
  .rows .r-in, .rows .r-was { grid-column: 3; }
  .rows .r-out, .rows .r-now { grid-column: 4; }
  .rows .r-in, .rows .r-out, .rows .r-was, .rows .r-now { white-space: nowrap; font-family: var(--page-mono); }
  .rows .r-in::after { content: ' in'; }
  .rows .r-out::before { content: '\\00a0·\\00a0'; }
  .rows .r-out::after { content: ' out'; }
  .rows .r-tokens::after { content: ' tokens'; }
  .rows .tc-row-method::after { content: none; }
  .rows .r-now::before { content: '\\00a0→\\00a0'; }
  .rows .r-note, .rows .r-note2 { grid-column: 1 / -1; font-family: var(--page-body); font-size: 12px; color: var(--muted); }
  .rows .r-cheapest::before { content: 'Cheapest: '; }
  .rows .r-sizes::before { content: 'Priced at '; }
  .rows .r-from::before { content: 'from '; }
  .rows .r-from::after { content: none; }
  .rows .r-each::after { content: ' each'; }
  .rows .r-1k::after { content: ' at 1K'; }
  .rows .r-sound::after { content: ' with sound'; }
  .rows .r-1k::after, .rows .r-sound::after { color: var(--muted); font-family: var(--page-body); font-size: 12px; font-weight: 400; }
  .rows .r-silent::after { content: ' silent'; }
  .rows .r-lowest::before { content: '\\00a0· from '; }
  .rows .r-lowest::after { content: none; }
  .rows .r-only { grid-column: 3 / -1; text-align: right; }
  /* The line beneath already says "Intro price". */
  .rows tr:has(.tag-promo) .rate-promo { display: none; }
  .rows .r-year::before { content: '\\00a0·\\00a0'; }
  .rows .r-year::after { content: ' a year'; }
  .rows .r-second::after { content: ' a second'; }
  .rows .r-clip::before { content: '\\00a0·\\00a0'; }
  .rows .r-clip::after { content: ' a clip'; }
  .rows .r-note:empty, .rows .r-sub:empty { display: none; }
  .long:has(.show-all input:not(:checked)) .rows tbody tr:nth-child(n + 26) { display: none; }
  .long .show-all {
    display: flex; align-items: center; justify-content: center; min-height: 48px; margin: 0 0 1rem;
    border: 1px solid var(--border); border-radius: 12px; background: var(--surface); font-weight: 600; cursor: pointer;
  }
  .show-all:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
  .show-all input:not(:checked) ~ .show-all__less, .show-all input:checked ~ .show-all__more { display: none; }
  /* A model's own rate card: name and price, the explanation beneath the name. */
  .rates tr {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 16px; padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .rates th[scope='row'] { grid-area: 1 / 1; font-size: 15px; color: var(--ink); }
  .rates td.rates__price { grid-area: 1 / 2; font-size: 16px; font-weight: 600; text-align: right; white-space: nowrap; }
  .rates td.rates__per1k, .rates th.rates__per1k { display: none; }
  .rates td.rates__note { grid-area: 2 / 1; font-size: 13px; line-height: 1.45; }
  .rates td.rates__note:empty { display: none; }
  /* Two bills in two boxes, the cheaper one green. */
  .bills thead { display: block; }
  .bills tr { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 16px 0; border-bottom: 1px solid var(--border); }
  .bills thead tr { padding: 0 0 8px; }
  .bills thead th { font-size: 13px; text-align: center; }
  .bills thead th:first-child, .bills thead th:last-child {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
  }
  .bills th[scope='row'] { grid-column: 1 / -1; font-size: 15px; color: var(--ink); }
  .bills .unit { font-size: 13px; }
  .bills td.bill {
    padding: 9px 6px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface-2);
    font-size: 17px; font-weight: 700; text-align: center; color: var(--ink);
  }
  .bills td.bill.save { border-color: var(--save); background: var(--save-soft); }
  .bills td.bills__gap { grid-column: 1 / -1; font-size: 13px; text-align: center; }
  .switch { display: flex; }
  .switch label { flex: 1; }
  .switch span { justify-content: center; min-height: 44px; }
  .cta { text-align: center; }
  .actions .cta { flex: 1 1 100%; padding: 12px 16px; }
  /* A two-model table fits a phone once its headings may wrap. */
  .tablewrap > table:not(.rows, .rates, .bills) :is(th, td) { padding-inline: 0.4rem; }
  .tablewrap > table:not(.rows, .rates, .bills) :is(th, td):first-child { padding-left: 0; }
  .tablewrap > table:not(.rows, .rates, .bills) :is(th, td):last-child { padding-right: 0; }
  .tablewrap > table:not(.rows, .rates, .bills) th { white-space: normal; }
}
/* On the narrowest phones the prices take a line of their own. */
/* A provider name too long to share its line with the context window and two
 * prices, on any phone: the prices take the next line. */
@media (max-width: 639px) {
  .rows .r-tight .r-in, .rows .r-tight .r-out { grid-row: 3; }
  .rows .r-tight .r-sub2 { grid-column: 2 / -1; }
}
@media (max-width: 379px) {
  .rows .r-in, .rows .r-out, .rows .r-was, .rows .r-now { grid-row: 3; }
  .rows .r-sub2 { grid-column: 2 / -1; }
}
@supports not selector(:has(*)) { .long .show-all { display: none; } }
/* A table that has to stay a table fades at its right edge while there is more
 * to scroll to. The fade follows the scroll position, so it is never there when
 * the table fits, and a browser without scroll timelines just scrolls. */
@media (max-width: 639px) {
  @supports (animation-timeline: scroll(self inline)) {
    .tablewrap { animation: edge-fade linear both; animation-timeline: scroll(self inline); }
  }
}
@keyframes edge-fade {
  0%, 96% { mask-image: linear-gradient(to right, #000 calc(100% - 2.5rem), transparent); }
  100% { mask-image: linear-gradient(to right, #000 100%, #000); }
}
ul.links { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.35rem; }
/* Label tint is 8%, not more: at 13% the green label measured 4.46:1 against
 * its own tint (axe needs 4.5). 8% keeps every token color, in both themes and
 * every canvas, at 4.6:1 or better. Text never under 12px (site floor). */
/* The Articles page (2026-12-21): the newest article as a feature with its
 * cover, then one row per article with its date, a colored type label, the
 * title, the summary and a "Read" cue. The label colors reuse the page tokens,
 * so dark mode and the accent picker carry through. */
.art-feature {
  display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 1.5rem; align-items: center;
  background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 1.1rem;
  color: var(--ink); text-decoration: none; margin: 0 0 1.5rem;
}
.art-feature img { width: 100%; height: auto; border-radius: 10px; border: 1px solid var(--border); display: block; }
.art-feature h2 { font-size: 1.7rem; line-height: 1.2; margin: 0.6rem 0; }
.art-feature p { color: var(--muted); margin: 0 0 0.9rem; }
.art-feature:hover h2, .art-row:hover .art-row__title { color: var(--accent); }
.art-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; }
.art-chip {
  --chip: var(--accent); display: inline-block; font-size: max(0.75rem, 12px); font-weight: 700; letter-spacing: 0.05em;
  text-transform: uppercase; padding: 0.2rem 0.6rem; border-radius: 999px; color: var(--chip);
  background: color-mix(in srgb, var(--chip) 8%, transparent); white-space: nowrap;
}
.art-chip[data-category='report'] { --chip: var(--save); }
.art-chip[data-category='pricing'] { --chip: var(--warn); }
.art-chip[data-category='how-to'] { --chip: var(--spec-legal); }
.art-date { color: var(--muted); font-size: 0.88rem; white-space: nowrap; }
.art-go { color: var(--accent); font-weight: 700; white-space: nowrap; }
ul.art-list {
  list-style: none; padding: 0; margin: 0 0 1.5rem; background: var(--surface);
  border: 1px solid var(--border); border-radius: 14px; overflow: hidden;
}
ul.art-list li + li { border-top: 1px solid var(--border); }
.art-row {
  display: grid; grid-template-columns: 7rem minmax(0, 1fr) auto; gap: 1.1rem; align-items: start;
  padding: 1rem 1.25rem; color: var(--ink); text-decoration: none;
}
.art-row:hover { background: var(--surface-2); }
.art-row .art-date { padding-top: 0.15rem; }
.art-row__text { display: flex; flex-direction: column; align-items: flex-start; gap: 0.3rem; min-width: 0; }
.art-row__title { font-weight: 700; font-size: 1.06rem; line-height: 1.35; }
.art-row__desc { color: var(--muted); font-size: 0.95rem; }
.art-row .art-go { align-self: center; }
@media (max-width: 760px) {
  .art-feature { grid-template-columns: minmax(0, 1fr); gap: 0.9rem; padding: 0.8rem; }
  .art-feature h2 { font-size: 1.35rem; }
  /* Phones: the date and the category chip share the first line; title and
   * summary run full width below. A row without a chip keeps its date alone. */
  .art-row { grid-template-columns: auto minmax(0, 1fr); column-gap: 0.6rem; row-gap: 0.35rem; align-items: center; padding: 0.9rem 1rem; }
  .art-row__text { display: contents; }
  .art-row .art-date { padding-top: 0; }
  .art-row .art-chip { justify-self: start; }
  .art-row__title, .art-row__desc { grid-column: 1 / -1; }
  .art-row .art-go { display: none; }
}
/* The price-history chart: plain SVG, colored from the page's tokens. The
 * output line is dashed as well as a different color, so the two lines are
 * told apart without relying on color alone. */
td.when { white-space: nowrap; }
/* The token counter: a text box, a model picker and a row of figures. */
.tc-label { display: block; font-weight: 600; margin: 0 0 0.35rem; }
.tc-text, .tc-select {
  width: 100%; font: inherit; color: var(--ink); background: var(--surface-2);
  border: 1px solid var(--border); border-radius: 8px; padding: 0.65rem 0.75rem;
}
.tc-text { min-height: 12rem; resize: vertical; font-family: var(--page-mono); font-size: 0.9rem; }
.tc-select { margin-bottom: 1rem; }
.tc-text:focus-visible, .tc-select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tc-stats { display: grid; gap: 0.75rem 1.25rem; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); margin: 0 0 0.5rem; }
.tc-stats dt { color: var(--muted); font-size: 0.8rem; }
.tc-stats dd { margin: 0; font-size: 1.35rem; font-weight: 650; font-variant-numeric: tabular-nums; }
.tc .note { margin: 0.75rem 0 1rem; }
.embed-preview { max-width: 100%; height: auto; }
/* The bill checker borrows the token counter's box and the estimators' fields. */
.bc-file { display: block; width: 100%; min-height: 44px; margin: 0 0 1rem; font: inherit; color: var(--ink); }
.bc-file::file-selector-button {
  min-height: 40px; margin-right: 0.75rem; padding: 0.4rem 0.9rem; font: inherit; font-weight: 600; color: var(--accent);
  background: var(--surface); border: 1px solid var(--border); border-radius: 8px; cursor: pointer;
}
.bc-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; margin: 0; }
.bc .bc-check { color: var(--accent-ink); background: var(--accent); border-color: var(--accent); }
.bc .bc-check:hover { background: var(--accent); opacity: 0.92; }
.bc-verdict { font-weight: 600; }
#bc-result:not(:empty) { margin: 1.5rem 0 0; }
/* The checker's sealed frame, and the document in it (src/chrome/bill-check.ts). */
.bc-frame iframe { display: block; width: calc(100% + 24px); height: 700px; margin: 0 -12px; border: 0; }
.bc-doc { display: flow-root; padding: 2px 12px 16px; }
#bc-sample { padding: 0.75rem 0.9rem; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; overflow-x: auto; font-size: 0.9rem; }
/* The image estimator: four inputs, up to four models, and a table. The
 * fields wrap onto as many rows as the screen needs, so a 375px phone gets a
 * column of them and never scrolls sideways. */
/* The video estimator (.ve-*) shares every rule: five inputs instead of four. */
.ie, .ve { margin: 1.5rem 0; }
.ie h2, .ve h2 { margin-top: 0; }
.ie-inputs, .ie-models, .ve-inputs, .ve-models { display: grid; gap: 0.75rem 1rem; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); margin: 0 0 1rem; }
.ie-field, .ve-field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; font-size: 0.9rem; }
.ie-field span, .ve-field span { font-weight: 600; }
.ie-field input, .ie-field select, .ve-field input, .ve-field select {
  width: 100%; min-width: 0; min-height: 44px; font: inherit; color: var(--ink); background: var(--surface-2);
  border: 1px solid var(--border); border-radius: 8px; padding: 0.5rem 0.6rem;
}
.ie-field input:focus-visible, .ie-field select:focus-visible, .ve-field input:focus-visible, .ve-field select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ie-needs-js[hidden], .ve-needs-js[hidden] { display: none; }
/* Speech and re-ranking prices: a price, its bill and the sum, on one table. */
.up-calculator .up-status { margin: 0; min-height: 1.5em; font-weight: 600; }
.rows.up-table .r-name a { text-decoration: underline; text-underline-offset: 0.15em; }
@media (min-width: 640px) {
  .up-table td { vertical-align: top; }
  .up-table .r-name, .up-table .r-sub { min-width: 8rem; }
  .up-table .up-price { min-width: 9rem; }
  .up-table .up-bill { font-weight: 700; }
  .up-table .r-note { min-width: 18rem; font-size: 0.85rem; color: var(--muted); }
}
/* Question-and-answer sections: plain headings and paragraphs, nothing to expand. */
.faq h3 { margin: 1.1rem 0 0.2rem; font-size: 1rem; }
.faq h3:first-child { margin-top: 0; }
.faq p { margin: 0; max-width: 46rem; overflow-wrap: anywhere; }
.index-figure { font-size: clamp(2.6rem, 9vw, 4rem); line-height: 1.05; }
/* A snippet with a copy button under it. The snippet wraps: a citation cut off
 * at the edge of a phone is one nobody copies whole. */
.copy { margin: 0.75rem 0 1.25rem; }
.copy pre {
  margin: 0 0 0.6rem; padding: 0.75rem 0.9rem; background: var(--surface-2); border: 1px solid var(--border);
  border-radius: 10px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.9rem;
}
.copy-btn {
  min-height: 44px; padding: 0.5rem 1rem; font: inherit; font-weight: 600; color: var(--accent);
  background: var(--surface); border: 1px solid var(--border); border-radius: 8px; cursor: pointer;
}
.copy-btn[hidden] { display: none; }
.copy-btn:hover { background: var(--surface-2); }
.chart-card { margin: 0 0 1rem; }
.chart { display: block; width: 100%; max-width: 640px; height: auto; margin: 0 auto; overflow: visible; }
.chart-grid { stroke: var(--border); stroke-width: 1; }
.chart-axis { fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.chart-label { fill: var(--ink); font-size: 12px; font-weight: 600; }
.chart-line { fill: none; stroke-width: 2.5; stroke-linejoin: round; }
.chart-line.chart-input, .chart-dot.chart-input { stroke: var(--accent); }
.chart-line.chart-output, .chart-dot.chart-output { stroke: var(--ink); }
.chart-line.chart-output { stroke-dasharray: 7 4; }
.chart-dot { fill: var(--surface); stroke-width: 2.5; }
figure.card figcaption { margin-top: 0.5rem; text-align: center; }
ul.plain { margin: 0; padding-left: 1.1rem; }
/* /changes/#new-models: only the days a model was added, by CSS alone. Every
 * day keeps its own #date address; a browser without :has() hides the links
 * and shows everything. */
/* Jumping to #new-models must land with the filter links below the sticky
 * header, or the way back is hidden under it. */
.change-filter-target { display: block; scroll-margin-top: 14rem; }
.change-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0 0 1rem; }
.change-filter a {
  border: 1px solid var(--border); border-radius: 999px; padding: 0.2rem 0.75rem;
  font-size: 0.9rem; text-decoration: none;
}
main:not(:has(#new-models:target)) .change-filter__all,
main:has(#new-models:target) .change-filter__new {
  background: var(--accent); border-color: var(--accent); color: var(--surface);
}
.change-filter-note { display: none; margin: 0 0 1rem; }
main:has(#new-models:target) .change-filter-note { display: block; }
main:has(#new-models:target) .change-day:not(.change-day--added),
main:has(#new-models:target) .change-kind:not(.change-kind--added) { display: none; }
@supports not selector(:has(*)) { .change-filter { display: none; } }
article p { margin: 0 0 1.1rem; max-width: 42rem; }
/* The app page is a few short paragraphs among a full-width list and badges, so
 * a 42rem cap on only the paragraphs made the page look narrower than it is. */
article.app-page p { max-width: none; }
article pre:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
article pre {
  background: var(--surface-2); border: 1px solid var(--border); border-radius: 8px;
  padding: 0.85rem 1rem; overflow-x: auto; font-size: 0.85rem; line-height: 1.5; margin: 0 0 1.1rem;
}
/* Article tables, numbered lists and figures (src/lib/seo/prose.ts). */
/* An article table is drawn as a card: an accent stripe and tinted header,
 * banded rows, the model name as a sticky row header on phones, old prices
 * struck through, new prices bold, and "Change" values as colored labels. */
article > .data-table {
  margin: 1.4rem 0 1.6rem; background: var(--surface); border: 1px solid var(--border);
  border-top: 4px solid var(--accent); border-radius: 12px; box-shadow: var(--shadow);
}
article > .data-table:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.data-table table { font-size: 0.95rem; }
.data-table thead th {
  background: var(--accent-soft); color: var(--accent); font-size: 0.74rem; font-weight: 700;
  letter-spacing: 0.06em; text-transform: uppercase; padding: 0.8rem 0.9rem;
  border-bottom: 1px solid var(--border);
}
.data-table td, .data-table tbody th { padding: 0.8rem 0.9rem; vertical-align: middle; }
.data-table tbody tr:nth-child(even) > * { background: var(--surface-2); }
.data-table tbody tr:hover > * { background: var(--accent-soft); }
.data-table tbody th {
  position: sticky; left: 0; z-index: 1; background: var(--surface); color: var(--ink);
  font-weight: 700; white-space: nowrap;
  width: auto;
}
.data-table .col-price, .data-table .col-was, .data-table .col-now, .data-table .col-date {
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.data-table td.col-price, .data-table td.col-now { font-weight: 700; color: var(--ink); }
.data-table td.col-now { font-size: 1.02rem; }
.data-table td.col-was { color: var(--muted); }
.data-table td.col-was s { text-decoration-color: var(--cost); text-decoration-thickness: 2px; }
.data-table td.col-date { color: var(--muted); font-size: 0.88rem; }
.data-table .cell-note {
  display: block; margin-top: 0.15rem; color: var(--muted); font-size: 0.8em; font-weight: 500; white-space: nowrap;
}
.data-table .tag {
  display: inline-block; padding: 0.22rem 0.6rem; border-radius: 999px; font-size: 0.8rem;
  font-weight: 700; white-space: nowrap;
}
.data-table .tag-down { background: var(--save-soft); color: var(--save); }
.data-table .tag-up { background: var(--warn-soft); color: var(--cost); }
.data-table .tag-ended { background: var(--warn-soft); color: var(--warn); }
.data-table .tag-info { background: var(--accent-soft); color: var(--accent); }
article ol { margin: 0 0 1.1rem; padding-left: 1.4rem; max-width: 42rem; }
article ol li { margin-bottom: 0.35rem; }
article > figure { margin: 0 0 1.1rem; }
article > figure img { display: block; max-width: 100%; height: auto; border-radius: 8px; }
article code { font-family: var(--page-mono); }
article :not(pre) > code {
  background: var(--surface-2); padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.88em;
}
/* The header is the calculator's own (src/styles/header.css, loaded beside this
 * sheet). Its mount point must not make a box of its own: a sticky header only
 * sticks inside its parent, and this parent would be exactly as tall as it. */
#site-header { display: contents; }
/* The footer, drawn to match the calculator's (src/styles/footer.css): the apps
 * band, four headed link columns beside the name, one "Listed on" row of
 * badges, then a last line with the license and the counts. */
.footer { margin-top: 3rem; border-top: 1px solid var(--border); }
.footer__inner {
  max-width: 1280px; margin: 0 auto; padding: 20px 24px 18px; display: flex; flex-direction: column;
  font-size: max(0.75rem, 12px); color: var(--muted);
}
.footer a { color: var(--accent); }
.footer__cols { display: grid; grid-template-columns: 1.5fr repeat(4, 1fr); gap: 20px 28px; padding: 22px 0 18px; }
.footer__brand-name { margin: 0 0 6px; font-size: 1rem; font-weight: 600; letter-spacing: -0.01em; color: var(--ink); }
.footer__brand p:not(.footer__brand-name) { margin: 0 0 10px; max-width: 34ch; line-height: 1.55; }
.footer__gh { display: inline-flex; align-items: center; min-height: 44px; font-weight: 500; }
.footer__gh + .footer__gh { margin-left: 18px; }
.footer__col h2 {
  margin: 0 0 6px; font-size: max(0.75rem, 12px); font-weight: 600; letter-spacing: 0.08em;
  text-transform: uppercase; color: var(--ink);
}
.footer__col ul { list-style: none; margin: 0; padding: 0; }
.footer__col a { display: block; padding: 4px 0; font-size: 0.8125rem; }
@media (max-width: 860px) {
  .footer__cols { grid-template-columns: 1fr 1fr; gap: 18px 20px; }
  .footer__brand { grid-column: 1 / -1; }
  .footer__col a { padding: 0; min-height: 44px; display: flex; align-items: center; }
}
/* Every badge card 30px tall and each strip 20px, 8px apart: the cards on
 * one line, then the four MCP-directory strips (mcpservers.org, MCP Market,
 * Wellknown, mcptry) on a line of their own, since ten do not fit in one; a
 * grid of two on a phone, each centered in an equal cell. The link carries the
 * 44px a thumb needs. */
.footer__badge {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
  border-top: 1px solid var(--border); padding-top: 10px;
}
.footer__listed { margin-right: 4px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.footer__badge a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; }
.footer__badge img { display: block; height: 30px; width: auto; }
.footer__badge img.footer__badge-strip { height: 20px; }
.footer__badge-break { flex-basis: 100%; height: 0; }
@media (max-width: 600px) {
  .footer__badge { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
  .footer__listed { grid-column: 1 / -1; }
  .footer__badge-break { display: none; }
  .footer__badge img { height: 32px; }
  .footer__badge a { min-width: 0; }
  .footer__badge img.footer__badge-strip { height: auto; max-height: 18px; max-width: 100%; }
}
.footer__legal {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 20px;
  border-top: 1px solid var(--border); margin-top: 8px; padding-top: 12px;
}
.footer__stats { font-family: var(--page-mono); font-variant-numeric: tabular-nums; }
/* The apps band at the top of every footer (src/styles/footer.css draws the
 * same one in the calculator): one row of the pitch, the store badges and the
 * QR codes. The store badge and QR rules below are the app page's; inside the
 * band they are re-sized to match the calculator's. */
.footer__apps {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px 28px;
  background: var(--accent-soft); border: 1px solid var(--border); border-radius: 8px; padding: 12px 16px;
}
.footer__apps-text { flex: 1 1 280px; }
.footer__apps-title { margin: 0; font-size: clamp(1.05rem, 0.9rem + 0.6vw, 1.25rem); line-height: 1.25; font-weight: 650; letter-spacing: -0.015em; color: var(--ink); }
.footer__apps-sub { margin: 4px 0 0; line-height: 1.45; }
.footer__apps .store-badges { margin: 0; gap: 10px; }
.footer__apps .store-qr { margin: 0; gap: 12px; }
.footer .store-qr__code { color: var(--muted); font-size: max(0.75rem, 12px); }
.footer__apps .store-qr__code img { width: 64px; height: 64px; border-radius: 8px; }
.footer__apps-credit { flex-basis: 100%; margin: 0; line-height: 1.5; }
@media (max-width: 860px), (hover: none) { .footer__apps-credit { display: none; } }
/* The app page. Badge links carry the 44px a thumb needs; the artwork is the
   stores' standard 40px. The QR codes show only on a wide screen with a
   hovering pointer, because the phone in your hand cannot scan itself. */
.store-badges { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 0 0 1.25rem; }
.store-badges a { display: inline-flex; align-items: center; min-height: 44px; }
.store-badges img { display: block; height: 40px; width: auto; }
.store-qr { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 1rem 1.5rem; margin: 0 0 1.5rem; }
.store-qr__hint { margin: 0 0 0.75rem; color: var(--muted); font-size: 0.9rem; }
.store-qr__code {
  display: flex; flex-direction: column; align-items: center; gap: 0.35rem;
  color: var(--muted); font-size: 0.85rem; font-weight: 600; text-decoration: none;
}
/* White in both themes: a QR code needs its light quiet zone to scan. */
.store-qr__code img { display: block; width: 132px; height: 132px; background: #fff; border: 1px solid var(--border); border-radius: 10px; }
@media (max-width: 860px), (hover: none) { .store-qr { display: none; } }
.credit { color: var(--muted); font-size: 0.78rem; margin-top: 2rem; }
/* Free-tier pages. The verdict is a word first and a color second: the label
 * carries the answer, the tint only helps a reader scan the comparison table.
 * Green is reserved for "you can start free", matching the app's rule that
 * green always means money kept. */
/* Plain words with a dot, not a pill: as a pill it looked like the site's
 * buttons, and visitors tapped it (session recordings, 2026-12-28). */
.verdict { font-size: 0.95rem; font-weight: 700; white-space: nowrap; }
.verdict::before {
  content: ''; display: inline-block; width: 0.55em; height: 0.55em; margin-right: 0.45em;
  border-radius: 50%; background: currentColor;
}
.verdict-ongoing { color: var(--save); }
.verdict-one-time { color: var(--accent); }
.verdict-unclear { color: var(--warn); }
.verdict-none { color: var(--muted); }
.answer .answer-next { display: flex; flex-wrap: wrap; gap: 0.25rem 1.5rem; margin-top: 0.75rem; font-weight: 600; }
.answer-next a { display: inline-flex; align-items: center; min-height: 44px; }
.answer { margin-top: 1rem; }
.answer p { margin: 0; }
.answer .answer-text { margin-top: 0.6rem; font-size: 1.08rem; line-height: 1.5; max-width: 42rem; }
ul.facts { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.75rem; }
.fact {
  background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
  padding: 0.85rem 1rem;
}
.fact > p { margin: 0 0 0.4rem; max-width: 46rem; }
.fact .src { font-size: 0.85rem; color: var(--muted); margin: 0.45rem 0 0; }
.fact .src a { color: var(--muted); }
.fact .conflict { font-size: 0.88rem; color: var(--warn); font-weight: 600; }
/* The vendor's own words, folded by default: the statement above is the
 * readable version, and this is the evidence for it. <details> opens without
 * a script, which is why it is used rather than a toggle. */
details.quote summary {
  cursor: pointer; font-size: 0.88rem; color: var(--accent); font-weight: 600;
  min-height: 24px; display: inline-flex; align-items: center;
}
details.quote blockquote {
  margin: 0.5rem 0 0; padding: 0.5rem 0.85rem; border-left: 3px solid var(--border);
  background: var(--surface-2); border-radius: 0 8px 8px 0; font-size: 0.92rem;
  overflow-wrap: anywhere;
}
details.quote blockquote p { margin: 0; }
@media (pointer: coarse) { details.quote summary { min-height: 44px; } }
th[scope='row'] { width: 40%; white-space: normal; }
@media (max-width: 639px) {
  .rows th[scope='row'], .rates th[scope='row'], .bills th[scope='row'] { width: auto; }
}
`;
