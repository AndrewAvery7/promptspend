/**
 * Email rendering.
 *
 * Mail clients are a decade behind browsers and disagree with each other, so
 * this is deliberately old-fashioned: tables for layout, styles inlined on the
 * elements that carry them, no external assets, no images at all. A `<style>`
 * block is included purely for the dark-mode media query, which the clients
 * that support it read and the rest ignore harmlessly.
 *
 * Every message is built as HTML *and* plain text. The text part is not a
 * fallback afterthought — a good number of readers use clients that prefer it,
 * spam filters treat a missing or lazy text part as a signal, and writing it
 * forces the content to make sense without layout.
 */

import {
  countChanges,
  describeChange,
  describeWeek,
  formatDay,
  formatDollars,
  summariseWeek,
  titleFor,
  type ChangeSet,
  type PriceChange,
  type WeekEntry,
} from '../changes';
import type { CatalogStatus, EndingPromotion } from '../catalog-status';
import { DIGEST_WORKLOADS, monthlyBill } from '../workloads';

const BRAND = '#2456e6';
const INK = '#15181d';
const MUTED = '#5f6b78';
const BORDER = '#dce2eb';
const SURFACE = '#ffffff';
const CANVAS = '#ebeff5';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface LayoutOptions {
  title: string;
  /** The grey line clients show next to the subject in the inbox list. */
  preheader: string;
  body: string;
  footer: string;
}

function layout({ title, preheader, body, footer }: LayoutOptions): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .ps-canvas { background: #0b0e14 !important; }
    .ps-card { background: #121722 !important; border-color: #27303f !important; }
    .ps-ink { color: #e9ecf2 !important; }
    .ps-muted { color: #93a0b4 !important; }
    .ps-rule { border-color: #27303f !important; }
    .ps-chip { background: #1a2130 !important; color: #93a0b4 !important; }
  }
  @media (max-width: 620px) {
    .ps-pad { padding: 24px !important; }
  }
</style>
</head>
<body class="ps-canvas" style="margin:0;padding:0;background:${CANVAS};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ps-canvas" style="background:${CANVAS};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td style="padding:0 0 18px 4px;">
        <span style="font:700 19px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BRAND};letter-spacing:-0.02em;">PromptSpend</span>
      </td></tr>
      <tr><td class="ps-card" style="background:${SURFACE};border:1px solid ${BORDER};border-radius:14px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td class="ps-pad" style="padding:34px 36px;font:400 15px/1.62 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};">
${body}
          </td></tr>
        </table>
      </td></tr>
      <tr><td class="ps-pad" style="padding:22px 36px 0;font:400 12.5px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED};" class="ps-muted">
${footer}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;"><tr>
<td style="background:${BRAND};border-radius:10px;">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 26px;font:600 15px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;text-decoration:none;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/**
 * A change rendered as a row: name, provider chip, and what happened.
 *
 * A plain price move is drawn as before → after for both sides. Anything with
 * more to say than that (a promotion, a price that moved twice) uses the same
 * sentence as the plain-text part, so the two cannot disagree.
 */
function changeRow({ change, path }: WeekEntry): string {
  const muted = (text: string) => `<span class="ps-muted" style="color:${MUTED};">${escapeHtml(text)}</span>`;
  const side = (before: number, after: number, label: string) =>
    before === after
      ? muted(`${formatDollars(after)} ${label}`)
      : `${muted(`${formatDollars(before)} → `)}<b>${escapeHtml(formatDollars(after))}</b>${muted(` ${label}`)}`;

  const movement =
    change.kind === 'price' && change.before && change.after && !change.promotion && !path
      ? `${side(change.before.input, change.after.input, 'input')}${muted(' · ')}${side(change.before.output, change.after.output, 'output')}${muted(' per 1M tokens')}`
      : `<span class="ps-ink" style="color:${INK};">${escapeHtml(withoutName(describeWeek({ change, path }), change))}</span>`;

  return `<tr><td class="ps-rule" style="padding:13px 0;border-bottom:1px solid ${BORDER};">
<div class="ps-ink" style="font-weight:600;color:${INK};">${escapeHtml(change.displayName)}
<span class="ps-chip" style="display:inline-block;margin-left:7px;padding:2px 7px;border-radius:5px;background:#f1f4f9;font:500 11px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED};vertical-align:1px;">${escapeHtml(change.provider)}</span></div>
<div style="margin-top:3px;font-size:14px;">${movement}</div>
</td></tr>`;
}

/** The row already carries the model's name in bold, so its sentence drops it. */
function withoutName(sentence: string, change: PriceChange): string {
  const rest = sentence.startsWith(change.displayName) ? sentence.slice(change.displayName.length) : sentence;
  const trimmed = rest.replace(/^[:\s]+/, '');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function changeTable(entries: WeekEntry[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px;">${entries
    .map(changeRow)
    .join('')}</table>`;
}

function footerHtml(unsubscribeUrl: string, preferencesUrl: string, siteUrl: string): string {
  return `<p style="margin:0 0 8px;">You are getting this because you asked PromptSpend to tell you when AI model prices move.
<a href="${escapeHtml(preferencesUrl)}" style="color:${BRAND};">Change what you get</a> ·
<a href="${escapeHtml(unsubscribeUrl)}" style="color:${BRAND};">Unsubscribe</a></p>
<p style="margin:0;">No tracking pixels, no click tracking. <a href="${escapeHtml(siteUrl)}" style="color:${BRAND};">${escapeHtml(siteUrl.replace(/^https:\/\//, ''))}</a></p>`;
}

function footerText(unsubscribeUrl: string, preferencesUrl: string, siteUrl: string): string {
  return `--
You are getting this because you asked PromptSpend to tell you when AI model prices move.
Change what you get: ${preferencesUrl}
Unsubscribe:         ${unsubscribeUrl}

No tracking pixels, no click tracking.
${siteUrl}`;
}

export interface Links {
  unsubscribeUrl: string;
  preferencesUrl: string;
  siteUrl: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Double opt-in. Nothing else is ever sent to an unconfirmed address. */
export function renderConfirmation(confirmUrl: string, siteUrl: string, scopeLabel: string): RenderedEmail {
  const body = `<h1 class="ps-ink" style="margin:0 0 14px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">Confirm your price alerts</h1>
<p style="margin:0 0 4px;">Confirm this address and PromptSpend will tell you when ${escapeHtml(scopeLabel)}.</p>
${button(confirmUrl, 'Confirm my subscription')}
<p class="ps-muted" style="margin:14px 0 0;font-size:13.5px;color:${MUTED};">The link opens a page with one button, and works for 48 hours. If you did not ask for this, ignore this message — nothing was subscribed and the address is deleted within a week.</p>`;

  const text = `Confirm your price alerts

Confirm this address and PromptSpend will tell you when ${scopeLabel}.

${confirmUrl}

The link opens a page with one button, and works for 48 hours. If you did not
ask for this, ignore this message — nothing was subscribed and the address is
deleted within a week.

--
${siteUrl}`;

  return {
    subject: 'Confirm your PromptSpend price alerts',
    html: layout({
      title: 'Confirm your PromptSpend price alerts',
      preheader: 'Confirm this address. The link works for 48 hours.',
      body,
      // No unsubscribe footer here: there is nothing yet to unsubscribe from,
      // and offering one would imply the address is already on a list.
      footer: `<p style="margin:0;">Sent because someone entered this address at <a href="${escapeHtml(siteUrl)}" style="color:${BRAND};">${escapeHtml(siteUrl.replace(/^https:\/\//, ''))}</a>. No other mail will arrive unless you confirm.</p>`,
    }),
    text,
  };
}

/** For somebody who signs up on the website and is on the list already. */
export function renderManageLink(manageUrl: string, siteUrl: string): RenderedEmail {
  const heading = 'You already get these alerts';
  const what =
    'Somebody, probably you, entered this address in the PromptSpend sign-up form. It is on the list already, so nothing has changed. To choose other models or how often you hear from us, open your settings.';
  const small =
    'The link works for 30 days, and anybody who has it can change these settings, so do not forward it. If this was not you, ignore this message.';
  const body = `<h1 class="ps-ink" style="margin:0 0 14px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">${heading}</h1>
<p style="margin:0 0 4px;">${what}</p>
${button(manageUrl, 'Manage my alerts')}
<p class="ps-muted" style="margin:14px 0 0;font-size:13.5px;color:${MUTED};">${small}</p>`;
  return {
    subject: 'Manage your PromptSpend price alerts',
    html: layout({
      title: 'Manage your PromptSpend price alerts',
      preheader: 'You are on the list already. Change what you get here.',
      body,
      footer: `<p style="margin:0;">Sent because someone entered this address at <a href="${escapeHtml(siteUrl)}" style="color:${BRAND};">${escapeHtml(siteUrl.replace(/^https:\/\//, ''))}</a>.</p>`,
    }),
    text: `${heading}\n\n${what}\n\n${manageUrl}\n\n${small}\n\n--\n${siteUrl}`,
  };
}

/**
 * Double opt-in for the mobile-launch list.
 *
 * Deliberately explicit that this is a single message and not a subscription,
 * because the reader has no other way to tell: an address that also gets price
 * alerts would otherwise see two near-identical confirmation mails and have no
 * idea they authorize different things.
 */
export function renderLaunchConfirmation(confirmUrl: string, siteUrl: string): RenderedEmail {
  const body = `<h1 class="ps-ink" style="margin:0 0 14px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">Confirm and you're on the launch list</h1>
<p style="margin:0 0 4px;">Confirm this address and PromptSpend will email you when the iPhone and Android apps are available to download — one message, then nothing more.</p>
${button(confirmUrl, 'Confirm my address')}
<p class="ps-muted" style="margin:14px 0 0;font-size:13.5px;color:${MUTED};">This is not a price-alert subscription and does not change any alerts you already receive. The link works for 48 hours. If you did not ask for this, ignore this message — nothing was recorded and the address is deleted within a week.</p>`;

  const text = `Confirm and you're on the launch list

Confirm this address and PromptSpend will email you when the iPhone and
Android apps are available to download — one message, then nothing more.

${confirmUrl}

This is not a price-alert subscription and does not change any alerts you
already receive. The link works for 48 hours. If you did not ask for this,
ignore this message — nothing was recorded and the address is deleted
within a week.

--
${siteUrl}`;

  return {
    subject: 'Confirm: Tell me when the PromptSpend apps launch',
    html: layout({
      title: 'Confirm: Tell me when the PromptSpend apps launch',
      preheader: 'One click to confirm — the link works for 48 hours.',
      body,
      // No unsubscribe footer, for the same reason as the price-alert
      // confirmation: there is nothing on a list yet to leave.
      footer: `<p style="margin:0;">Sent because someone entered this address at <a href="${escapeHtml(siteUrl)}" style="color:${BRAND};">${escapeHtml(siteUrl.replace(/^https:\/\//, ''))}</a>. No other mail will arrive unless you confirm.</p>`,
    }),
    text,
  };
}

/** Passwordless native preference access. The code is short-lived and single-use. */
export function renderManageCode(code: string, siteUrl: string): RenderedEmail {
  const body = `<h1 class="ps-ink" style="margin:0 0 14px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">Your alert management code</h1>
<p style="margin:0 0 18px;">Enter this code in the PromptSpend app to review or change your email alerts:</p>
<p class="ps-ink" style="margin:0;padding:18px;border:1px solid ${BORDER};border-radius:12px;text-align:center;font:700 32px/1.1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:0.22em;color:${INK};">${escapeHtml(code)}</p>
<p class="ps-muted" style="margin:16px 0 0;font-size:13.5px;color:${MUTED};">The code expires in 10 minutes and works once. PromptSpend will never ask you to send this code to another person.</p>`;

  const text = `Your PromptSpend alert management code

${code}

Enter this code in the PromptSpend app. It expires in 10 minutes and works once.
PromptSpend will never ask you to send this code to another person.

--
${siteUrl}`;

  return {
    subject: 'Your PromptSpend alert management code',
    html: layout({
      title: 'Your PromptSpend alert management code',
      preheader: `${code} · Expires in 10 minutes.`,
      body,
      footer: `<p style="margin:0;">If you did not request this code, ignore this message. Your alert preferences have not changed.</p>`,
    }),
    text,
  };
}

/**
 * How we know, in a sentence or two that are true of every change in the set.
 *
 * A promotion that ended by date was not detected: its day passed. Our reading
 * of the vendor's page is mentioned only when there was one afterwards.
 */
function basisFor(set: ChangeSet): string {
  // Image and video prices are often entered by hand, so the check is not credited with them.
  const detected = set.changes.some((change) => change.media)
    ? `Recorded ${formatDay(set.generatedAt)}.`
    : `Detected ${formatDay(set.generatedAt)} in the daily price check.`;
  const ended = set.changes.flatMap(({ promotion }) =>
    promotion?.event === 'ended' && promotion.until ? [promotion] : [],
  );
  if (ended.length === 0) return detected;

  const vendors = new Set(set.changes.map((change) => change.provider)).size;
  const [whose, page] =
    vendors === 1 ? ["The vendor's", 'its pricing page'] : ["The vendors'", 'their pricing pages'];
  if (ended.length < set.changes.length)
    return `${detected} Endings follow ${whose.replace('The', 'the')} stated end date.`;

  const dates = [...new Set(ended.map((promotion) => formatDay(promotion.until!)))];
  const stated =
    dates.length === 1
      ? `${whose} stated end date was ${dates[0]}.`
      : `${whose} stated end dates were ${dates.slice(0, -1).join(', ')} and ${dates.at(-1)}.`;
  const checks = ended.map((promotion) => promotion.checkedOn);
  if (checks.some((day) => day === undefined)) return stated;
  const oldest = checks.sort()[0]!;
  return `${stated} Our check of ${page} on ${formatDay(oldest)} found the standard price.`;
}

export function renderInstantAlert(set: ChangeSet, links: Links): RenderedEmail {
  const headline = titleFor(set);
  const detected = basisFor(set);

  const body = `<h1 class="ps-ink" style="margin:0 0 6px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">${escapeHtml(headline)}</h1>
<p class="ps-muted" style="margin:0;font-size:13.5px;color:${MUTED};">${escapeHtml(detected)}</p>
${changeTable(set.changes.map((change) => ({ change })))}
${button(links.siteUrl, 'Re-run your estimate')}`;

  const text = `${headline}
${detected}

${set.changes.map((change) => `  • ${describeChange(change)}`).join('\n')}

Re-run your estimate: ${links.siteUrl}

${footerText(links.unsubscribeUrl, links.preferencesUrl, links.siteUrl)}`;

  return {
    // Says what happened, not that something happened: "PromptSpend update" is
    // what a reader learns nothing from and eventually stops opening.
    subject: subjectLine(headline),
    html: layout({
      title: headline,
      preheader: set.changes.map(describeChange).join(' · ').slice(0, 140),
      body,
      footer: footerHtml(links.unsubscribeUrl, links.preferencesUrl, links.siteUrl),
    }),
    text,
  };
}

export function renderDigest(
  sets: ChangeSet[],
  links: Links,
  status: CatalogStatus | null = null,
  ending: EndingPromotion[] = [],
): RenderedEmail {
  const entries = summariseWeek(sets);
  const quiet = entries.length === 0;
  const headline = quiet
    ? 'A quiet week in AI model pricing'
    : `This week in AI model pricing: ${countChanges(entries.map((entry) => entry.change))}`;

  // Only what is known. It used to add that "every source agreed", which
  // nothing had checked and which was sometimes untrue. The figures come from
  // the published check, and without them nothing is claimed.
  const checked = status
    ? `At the last check, on ${formatDay(status.checkedAt)}, vendors' own pages confirmed ${status.confirmed} prices, and ${
        status.disputed === 0
          ? 'none are marked as disputed.'
          : `${status.disputed} ${status.disputed === 1 ? 'is' : 'are'} marked as disputed.`
      }`
    : '';
  const intro = quiet
    ? 'Nothing moved in the models you follow this week.'
    : 'Here is everything that moved in the models you follow.';
  const bills = billLines(entries);
  const endings = ending.map(endingLine);

  const body = `<h1 class="ps-ink" style="margin:0 0 6px;font:700 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.02em;">${escapeHtml(headline)}</h1>
<p style="margin:0;">${escapeHtml(intro)}</p>
${checked ? `<p class="ps-muted" style="margin:10px 0 0;font-size:13.5px;color:${MUTED};">${escapeHtml(checked)} <a href="${links.siteUrl}corrections/" style="color:${BRAND};">How prices are checked</a></p>` : ''}
${quiet ? '' : changeTable(entries)}
${bills.length > 0 ? section('What that does to a monthly bill', bills, BILL_NOTE) : ''}
${endings.length > 0 ? section('Promotions ending soon', endings) : ''}
${button(links.siteUrl, quiet ? 'Open PromptSpend' : 'See what it costs you')}`;

  const text = `${headline}

${intro}${checked ? `\n${checked}` : ''}
${quiet ? '' : `\n${entries.map((entry) => `  • ${describeWeek(entry)}`).join('\n')}\n`}${textSection('What that does to a monthly bill', bills, BILL_NOTE)}${textSection('Promotions ending soon', endings)}
${links.siteUrl}

${footerText(links.unsubscribeUrl, links.preferencesUrl, links.siteUrl)}`;

  return {
    subject: subjectLine(headline),
    html: layout({
      title: headline,
      preheader: quiet
        ? 'No price changes in the models you follow.'
        : entries.map(describeWeek).join(' · ').slice(0, 140),
      body,
      footer: footerHtml(links.unsubscribeUrl, links.preferencesUrl, links.siteUrl),
    }),
    text,
  };
}

const BILL_NOTE =
  'Per month of 30 days, before caching or batch discounts. Support chatbot: 2,500 six-turn conversations a day. Document summarizer: 1,000 long documents a day. Coding agent: 200 twelve-turn sessions a day.';

/** More than this many bills stops being something anybody reads. */
const MAX_BILLS = 5;

/** "Claude Sonnet 5: Support chatbot $1,234 → $1,500, …" for each price that moved. */
function billLines(entries: WeekEntry[]): string[] {
  const moved = entries.filter(
    ({ change, returned }) => change.kind === 'price' && change.before && change.after && !returned,
  );
  const lines = moved
    .slice(0, MAX_BILLS)
    .map(
      ({ change }) =>
        `${change.displayName}: ${DIGEST_WORKLOADS.map(
          (profile) =>
            `${profile.label} ${wholeDollars(monthlyBill(profile, change.before!))} → ${wholeDollars(monthlyBill(profile, change.after!))}`,
        ).join(', ')}`,
    );
  if (moved.length > MAX_BILLS) lines.push(`and ${moved.length - MAX_BILLS} more on the site`);
  return lines;
}

function wholeDollars(amount: number): string {
  if (amount > 0 && amount < 1) return 'under $1';
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

function endingLine({ displayName, until, now, standard, off }: EndingPromotion): string {
  if (!now || !standard)
    return `${displayName}, through ${formatDay(until)}: ${off}% off, then the standard price unless it is extended`;
  return `${displayName}, through ${formatDay(until)}: ${formatDollars(now.input)} → ${formatDollars(standard.input)} input, ${formatDollars(now.output)} → ${formatDollars(standard.output)} output per 1M tokens, unless it is extended`;
}

function section(title: string, lines: string[], note = ''): string {
  return `<h2 class="ps-ink" style="margin:22px 0 6px;font:600 16px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};">${escapeHtml(title)}</h2>
${lines.map((line) => `<p style="margin:0 0 6px;font-size:14px;">${escapeHtml(line)}</p>`).join('\n')}
${note ? `<p class="ps-muted" style="margin:0;font-size:13px;color:${MUTED};">${escapeHtml(note)}</p>` : ''}`;
}

function textSection(title: string, lines: string[], note = ''): string {
  if (lines.length === 0) return '';
  return `\n${title}\n${lines.map((line) => `  • ${line}`).join('\n')}\n${note ? `${note}\n` : ''}`;
}

/** One line, and short enough that an inbox shows all of it. */
function subjectLine(headline: string): string {
  const line = headline.replace(/\s+/g, ' ').trim();
  return line.length <= 110 ? line : `${line.slice(0, 109).trimEnd()}…`;
}
