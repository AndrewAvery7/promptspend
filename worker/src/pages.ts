/**
 * The handful of pages the worker serves directly.
 *
 * Confirmation and unsubscribe have to work in a webmail preview pane, in a
 * text browser, and with JavaScript disabled — a one-click unsubscribe that
 * depends on a React bundle loading is not an unsubscribe. So these are
 * self-contained documents with inline styles and no scripts, sharing the app's
 * palette but none of its code.
 */

const STYLE = `
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    background: #ebeff5; color: #15181d;
    font: 400 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  }
  .card {
    width: 100%; max-width: 520px; background: #fff; border: 1px solid #dce2eb;
    border-radius: 14px; padding: 38px 40px;
    box-shadow: 0 1px 2px rgb(21 24 29 / 5%), 0 6px 24px rgb(21 24 29 / 7%);
  }
  .brand { font-weight: 700; font-size: 19px; letter-spacing: -0.02em; color: #2456e6; margin: 0 0 22px; }
  h1 { margin: 0 0 12px; font-size: 25px; line-height: 1.24; letter-spacing: -0.02em; }
  p { margin: 0 0 14px; }
  p.muted { color: #5f6b78; font-size: 14.5px; }
  a.btn {
    display: inline-block; margin-top: 12px; padding: 13px 26px; border-radius: 10px;
    background: #2456e6; color: #fff; text-decoration: none; font-weight: 600;
  }
  a { color: #2456e6; }
  /* A paragraph directly after the button — the launch page's "changed your
     mind" line — otherwise sits against it, reading as the button's caption
     rather than as the separate afterthought it is. */
  a.btn + p { margin-top: 20px; }
  form { margin-top: 12px; }
  button {
    padding: 13px 26px; border: 0; border-radius: 10px; background: #2456e6; color: #fff;
    font: 600 16px/1 inherit; cursor: pointer;
  }
  @media (prefers-color-scheme: dark) {
    body { background: #0b0e14; color: #e9ecf2; }
    .card { background: #121722; border-color: #27303f; }
    p.muted { color: #93a0b4; }
    .brand, a { color: #7c9dff; }
    a.btn, button { background: #2456e6; color: #fff; }
  }
`;

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function page(options: { title: string; heading: string; body: string; status?: number }): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(options.title)} · PromptSpend</title>
<style>${STYLE}</style>
</head>
<body>
  <main class="card">
    <p class="brand">PromptSpend</p>
    <h1>${escapeHtml(options.heading)}</h1>
    ${options.body}
  </main>
</body>
</html>`;

  return new Response(html, {
    status: options.status ?? 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      // These pages carry a bearer token in the URL. Framing them would let
      // another site clickjack the unsubscribe button.
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
    },
  });
}

export function unsubscribedPage(siteUrl: string): Response {
  return page({
    title: 'Unsubscribed',
    heading: "You're unsubscribed",
    body: `<p>That address will not receive any more PromptSpend price alerts. It takes effect immediately — there is no "up to 10 days" here.</p>
      <p class="muted">Your address and the list of models you followed have been deleted, not flagged. If you subscribe again later it starts fresh.</p>
      <a class="btn" href="${escapeHtml(siteUrl)}">Back to PromptSpend</a>`,
  });
}

export function confirmUnsubscribePage(token: string): Response {
  // Mail clients and security scanners prefetch links. A GET that unsubscribes
  // on sight means a scanner can silently remove someone from the list, so the
  // GET asks and the POST acts. One-click unsubscribe from the mail client is
  // unaffected: RFC 8058 sends a POST directly.
  return page({
    title: 'Unsubscribe',
    heading: 'Unsubscribe from price alerts?',
    body: `<p>Confirm and PromptSpend will stop emailing this address.</p>
      <form method="POST" action="/v1/email/unsubscribe">
        <input type="hidden" name="t" value="${escapeHtml(token)}">
        <button type="submit">Yes, unsubscribe me</button>
      </form>`,
  });
}

/**
 * The page a confirmation link opens: it asks, and the button acts.
 *
 * Company mail systems open links to check them. When opening the link was
 * enough, such a system could subscribe somebody who never asked, and was shown
 * the link to their settings as well.
 */
export function confirmSubscriptionPage(token: string): Response {
  return page({
    title: 'Confirm price alerts',
    heading: 'Confirm price alerts for your address?',
    body: `<p>PromptSpend will email you when prices move, as you chose when you signed up.</p>
      <form method="POST" action="/v1/email/confirm">
        <input type="hidden" name="t" value="${escapeHtml(token)}">
        <button type="submit">Confirm my alerts</button>
      </form>
      <p class="muted">Did not ask for this? Close this page. Nothing was subscribed, and the address is deleted within a week.</p>`,
  });
}

export function confirmLaunchPage(token: string): Response {
  return page({
    title: 'Confirm your address',
    heading: 'Join the app-launch list?',
    body: `<p>One email when the apps are out, and nothing else.</p>
      <form method="POST" action="/v1/launch/confirm">
        <input type="hidden" name="t" value="${escapeHtml(token)}">
        <button type="submit">Confirm my address</button>
      </form>`,
  });
}

export function launchConfirmedPage(siteUrl: string, unsubscribeUrl: string): Response {
  // The unsubscribe link is on this page, not only in the eventual launch
  // email. Otherwise the one message is also the first opportunity to leave,
  // which means consent cannot be withdrawn for however many months sit
  // between confirming and shipping.
  return page({
    title: 'Confirmed',
    // Not "We'll tell you once" — "once" reads as "as soon as" before it reads
    // as "one time", so the heading lands as an unfinished clause. And not
    // "You're on the list", which is the price-alert page's heading; these two
    // pages must not be mistakable for each other.
    heading: "You're on the launch list",
    body: `<p>When the PromptSpend apps are live on the App Store and Google Play, this address gets one email with the links. That is the only message this list sends.</p>
      <p class="muted">It is separate from price alerts — confirming here did not subscribe you to those, and if you already get them nothing has changed.</p>
      <a class="btn" href="${escapeHtml(siteUrl)}">Back to PromptSpend</a>
      <p class="muted">Changed your mind? <a href="${escapeHtml(unsubscribeUrl)}">Remove this address</a> — it works now and for a year, and the launch email carries the same link.</p>`,
  });
}

export function launchUnsubscribedPage(siteUrl: string): Response {
  return page({
    title: 'Removed',
    heading: "You're off the list",
    body: `<p>That address has been deleted from the app-launch list and will not receive the release announcement.</p>
      <p class="muted">If you also receive PromptSpend price alerts, those are a separate list and are unaffected.</p>
      <a class="btn" href="${escapeHtml(siteUrl)}">Back to PromptSpend</a>`,
  });
}

export function confirmLaunchUnsubscribePage(token: string): Response {
  // Same GET-asks / POST-acts split as price alerts, and for the same reason:
  // mail scanners prefetch links, and a GET that acted on sight would let one
  // quietly remove someone from the list.
  return page({
    title: 'Unsubscribe',
    heading: 'Leave the app-launch list?',
    body: `<p>Confirm and PromptSpend will not email this address when the apps go live.</p>
      <form method="POST" action="/v1/launch/unsubscribe">
        <input type="hidden" name="t" value="${escapeHtml(token)}">
        <button type="submit">Yes, remove me</button>
      </form>`,
  });
}

export function expiredLinkPage(what: string): Response {
  return page({
    status: 410,
    title: 'Link expired',
    heading: 'That link has expired',
    body: `<p>${escapeHtml(what)}</p>
      <p class="muted">Links are signed and time-limited so that a forwarded email cannot be used to change someone else's settings.</p>`,
  });
}
