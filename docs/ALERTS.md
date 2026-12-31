# Price alerts

Two delivery channels — Web Push and email — served by a Cloudflare Worker in
[`worker/`](../worker). This document covers how it fits together, how to switch
the custom domain on, and what to do when something misbehaves.

---

## What exists

| Piece           | Where                                                        | Notes                                             |
| --------------- | ------------------------------------------------------------ | ------------------------------------------------- |
| Alerts API      | `worker/`                                                    | Cloudflare Worker, `promptspend-alerts`           |
| Subscriber data | D1 `promptspend-alerts`                                      | `5b28b2b1-1b5e-4209-a771-e5ec24ca32b1`            |
| Browser client  | `src/lib/alerts/`, `src/components/AlertsPanel.tsx`          |                                                   |
| Native client   | `apps/mobile/src/lib/emailAlerts.ts`, `EmailAlertCenter.tsx` | Native UI; isolated Turnstile WebView only        |
| Service worker  | `public/sw.js`                                               | Push display only — deliberately no offline cache |
| Change notifier | `scripts/notify-alerts.ts`                                   | On a price push to `main`, and once a day         |

There is no KV binding. There was one, and nothing ever read it; an unused
binding is a claim about what this Worker can reach, and that claim should be
true.

Live at `https://api.promptspend.dev`, attached as a custom domain in
`worker/wrangler.jsonc` — see [DOMAINS.md](DOMAINS.md). The Worker's own
`workers.dev` address is switched off (it answered 404 on December 29, 2026).

### Endpoints

| Method       | Path                       | Purpose                                                 |
| ------------ | -------------------------- | ------------------------------------------------------- |
| `GET`        | `/health`                  | Are alerts getting out? (see [Diagnosing](#diagnosing)) |
| `GET`        | `/v1/config`               | What the browser needs before offering either channel   |
| `POST`       | `/v1/push/subscribe`       | Add or update a device, once it has taken a message     |
| `POST`       | `/v1/push/renew`           | Move a device to a new address, choices included        |
| `POST`       | `/v1/push/status`          | What is saved for one device                            |
| `POST`       | `/v1/push/unsubscribe`     | Forget one                                              |
| `POST`       | `/v1/push/test`            | Send one notification to the caller's own endpoint      |
| `POST`       | `/v1/email/subscribe`      | Start double opt-in                                     |
| `POST`       | `/v1/email/manage/request` | Send an enumeration-resistant, short-lived code         |
| `POST`       | `/v1/email/manage/verify`  | Exchange a valid one-time code for preferences          |
| `GET`/`POST` | `/v1/email/confirm`        | GET asks, POST activates                                |
| `GET`/`POST` | `/v1/email/unsubscribe`    | GET asks, POST acts (see below)                         |
| `GET`/`POST` | `/v1/preferences`          | Read and update, authenticated by a signed token        |
| `POST`       | `/v1/launch/subscribe`     | Closed: 410 Gone with the store links (see below)       |
| `GET`/`POST` | `/v1/launch/confirm`       | GET asks, POST activates                                |
| `GET`/`POST` | `/v1/launch/unsubscribe`   | GET asks, POST acts                                     |
| `POST`       | `/v1/app-error`            | Count an error in the phone app's code (see below)      |
| `POST`       | `/v1/notify`               | HMAC-signed, called by CI when prices move              |

### Errors from the phone apps

`/v1/app-error` is not about alerts. It lives here because this Worker already
has a counter table, an hourly limit and a timer that runs four times a day. The apps report an
error in their own JavaScript as seven fields, each checked against a closed
list or a strict shape (`src/app-errors.ts`): never a message, a name or
anything typed. Reports are counted in `rate_limits`, so there is no migration.
The timer moves the counts into one GitHub issue, "App errors on phones", and
deletes them. Without `GITHUB_DISPATCH_TOKEN` they wait in the table, at most
100 different ones.

### The mobile-launch list (closed)

A second, deliberately separate list that existed to send exactly one message:
an email when the iPhone and Android apps were downloadable. It had its own
table (`launch_subscribers`, migration `0003`), its own token purposes
(`launch-confirm`, `launch-unsubscribe`), its own Turnstile action and its own
confirmation copy, so neither opt-in could silently authorize the other.

**Closed on 2026-09-23, when both apps went live.** The website banner that
collected addresses now links to the stores, and `/v1/launch/subscribe` answers
`410 Gone` with the two store URLs, so anything still posting learns what
happened rather than getting a 404. Confirm and unsubscribe still resolve, so a
link mailed before the close still reaches a page that makes sense.

The announcement send was never built, and did not need to be. The list held one
confirmed address — the developer's own test signup from 2026-08-25 — so there
was no one to announce to. Per the privacy policy ("the entire list is deleted
once the launch announcement has been sent"), the table was emptied the same
day. The table and migration stay: dropping them would need a new migration
for no benefit, and an empty table costs nothing.

Deploying it is `npm run release` from `worker/`, which is
`migrate:remote` then `deploy`, in that order and only continuing if the first
succeeds. The order is not cosmetic: the new handlers query
`launch_subscribers`, so deploying the code first opens a window where every
request to `/v1/launch/subscribe` fails on a missing table. Applying the
migration first is harmless in the other direction — the running Worker simply
does not know the table is there yet.

---

## Switching it on

The domain cutover — nameservers, DNS records, Worker route, repository
variables — is in **[DOMAINS.md](DOMAINS.md)**. The two steps below are
alerts-specific and are the last things to happen.

### Turn on email

Email Sending requires the sending domain to use Cloudflare DNS, which the
cutover arranges.

1. Cloudflare dashboard → **Compute → Email Service → Email Sending → Onboard
   Domain** → `promptspend.com`. This adds SPF, DKIM, DMARC and the `cf-bounce`
   MX records.
2. Create an API token with **Email Sending: Edit**.
3. `cd worker && npx wrangler secret put EMAIL_API_TOKEN`
4. In `wrangler.jsonc` set `"EMAIL_TRANSPORT": "cloudflare"` and
   `"EMAIL_FROM": "alerts@promptspend.com"`, then deploy.

**All four are done** — `wrangler.jsonc` carries `"EMAIL_TRANSPORT":
"cloudflare"` and `"EMAIL_FROM": "alerts@promptspend.com"`. The steps are kept as
the runbook for a redeployment or a second environment.

Before step 4, `EMAIL_TRANSPORT` is `console`: the flows all run and the messages
are logged rather than sent. `GET /v1/config` reports `emailEnabled` and the UI
says so plainly rather than offering a form that cannot work.

### Turn on Turnstile

Not optional in production. Without it, a script posting addresses to
`/v1/email/subscribe` sends a confirmation email for each one — burning the free
quota and the domain's sending reputation.

1. Cloudflare dashboard → **Turnstile → Add site**.
2. Put the site key in `wrangler.jsonc` as `TURNSTILE_SITE_KEY`.
3. `npx wrangler secret put TURNSTILE_SECRET_KEY`, then deploy.

Steps 1 and 2 are done — the site key is in `wrangler.jsonc`. Whether the secret
is set is not visible from this repository by design, and it is the secret that
switches enforcement on.

The secret being set is what switches enforcement on. The browser reads the site
key from `/v1/config`, so no front-end rebuild is needed.

The native app renders `public/mobile-turnstile.html` in an ephemeral WebView.
That page receives only the public site key and light/dark choice and returns a
Turnstile token; email addresses, selected models, scenarios, and prompt text
never enter the WebView. The Worker validates the mobile action server-side.

Apply `worker/migrations/0002_email_manage_codes.sql` before deploying the
native management endpoints. Codes expire after ten minutes, are stored only as
an HMAC bound to the subscriber id, work once, and are invalidated after five
failed attempts. Request responses are identical for active and unknown
addresses, and lookup/delivery runs after the response, so neither content nor
email-provider latency discloses list membership.

---

## Costs

Everything except email sits inside the Workers Paid allowances by a wide
margin. At 10,000 subscribers and 15 change events a month the worker uses
roughly 0.5% of the request allowance, 1% of CPU, and 0.0006% of D1 row reads.

Email is the only meter that bites: 3,000 messages a month are included, then
$0.35 per thousand. A weekly digest stays free to about 690 subscribers; 5,000
subscribers costs about $6.50 a month. Push has no variable cost at any scale —
delivery is handled by the browser vendors' own push services.

---

## Design decisions worth knowing

**Push encryption is written out rather than imported.** The mainstream
`web-push` library targets Node's crypto module and does not run unmodified on
Workers, and a dependency that can read every notification body is one worth not
having. `worker/src/push/encrypt.ts` implements RFC 8291 in about a hundred
lines of WebCrypto, and `encrypt.test.ts` checks its output byte for byte
against the worked example in RFC 8291 §5. That is the one test in this project
measured against an external authority rather than our own expectations — a
round-trip test passes just as happily when both halves share a misreading, and
the browser is the thing that actually has to open these messages.

**Tokens are purpose-scoped.** A confirm, unsubscribe or preferences link is an
HMAC over its own claims, with the purpose inside the signature. Without that,
the unsubscribe link in a footer would also be a credential for editing that
subscriber's settings — and unsubscribe links get forwarded, archived and
prefetched by mail scanners.

**No GET subscribes or unsubscribes.** Because scanners prefetch links, a GET
renders a confirmation button and the POST performs the action. RFC 8058 one-click
unsubscribe from the mail client is unaffected: it POSTs directly.

**A settings link lasts 30 days, and carries its key after a `#`.** That part of
an address is never sent to a server, and the site takes it out of the address
bar first. Unsubscribe links last a year. To cancel every settings link one
person was sent before now, set `links_valid_from` on their row in
`email_subscribers` to the current time (ISO 8601, UTC); links sent afterwards
work, and so does unsubscribing.

**The sign-up form can send one address three emails a day, of which one
connection can cause two.** The count is kept under a keyed hash of the address,
and is the same whether or not it is already subscribed. One connection never
gets the whole allowance, and even when it is used up the choices are saved: the
link already sent confirms them, so a stranger cannot shut anybody out.
300 sign-up emails in a day, all addresses together, pause sign-ups until
midnight UTC and raise the delivery alarm; one connection can cause 20 of them.
The pause is looked at before anything is counted, so nobody loses an attempt to
it. Limits per connection count an IPv6 `/64` as one.

**A push device is added once it has taken a message.** Anybody can invent an
address on a real push service. Turning alerts on sends a welcome notification,
and only a device whose push service accepts it joins the list.

**Push endpoints are restricted to known hosts.** Without the allowlist in
`worker/src/lib/validate.ts`, the endpoint field is a server-side request
forgery primitive — an attacker registers an internal URL and the worker POSTs
to it from Cloudflare's network on every price change.

**Idempotency is a primary key, not a check.** Each (event, subscriber, channel)
is one row in `deliveries`, written in the same transaction as the event itself.
The event id is derived from the changes and from the run they are measured
against, so a re-run of the notify job is a no-op while the same move happening
again next month is news.

**Messages are owed, not attempted.** `worker/src/db/outbox.ts` keeps the list:
a change queues everyone it is for, sending starts at once, and a timer every
five minutes works through whatever is left. An email is tried for three days and
a push for one, after growing waits; then it is no longer news. Two runs can
never take the same message, and a run that dies holding one gives it back after
twenty minutes. If it died in the moment between the provider accepting a message
and the result being saved, that message is sent twice: repeating an alert is
better than dropping it.

**An email nobody answered about is repeated once, never more.** A timeout or a
bare 5xx does not say whether the message was sent, and each further try may be
another copy. The second try comes 45 minutes later. If that is not answered
either, the message is recorded as `unknown` and the alarm says so. Until the
provider has accepted something, a run sends one email at a time and stops at the
first that gets no answer, so an outage puts one message in doubt, not the list.

**Only the person at fault pays for a failure.** An address is retired after
three bounces in a row, and a bounce is only what the provider says is one: the
address in `permanent_bounces`, or code 10205 while other mail in the same run is
being accepted. Cloudflare gives 10205 for a suppressed reader and for a
suppressed _sender_ alike, so when nothing gets through it counts against nobody
and the alerts stay owed. The same test decides whether a message refused three
times is dropped. An expired key, a paused account or an outage never counts
against anybody. A push service's refusal counts against one device only if other
devices are getting through, and the fifth in a row takes it off the list. A
device whose keys are not real keys can never be sent anything, so it goes at the
first attempt; sign-up refuses such keys, and adds a device only once it has
taken the welcome message.

**The notifier compares prices in force, not files.** Each run of
`notify-alerts.yml` works out what a caller paid when the workflow last
succeeded (that run's commit, at that run's time) and what they pay now, using
the same `effectivePricing` the site and the API use. A promotion that ends by
date therefore produces an alert although no file changed. Subscribers are told
when a promotion starts, is extended or ends; a promotion about to end is not
announced in advance.

**An end date is a plan, so an ending is announced only once it is one.** Not
before 12:00 UTC on the day after (vendors do not name a time zone), not while
the row is flagged for review, and not while the vendor's page, read after the
end, still shows the promotional price; a page that cannot be read gets one more
day. Until then subscribers are taken to believe the promotion is still on, so an
extension found meanwhile reads "extended". The message gives the vendor's stated
date, and mentions our own check only if that reading showed the standard price.
An ending still in doubt after 14 days is dropped, with a warning in the run's
log. The rule and its reasons are in `scripts/lib/promotion-end.ts`.

**Image and video models are in the same message, in their own units.** A price per
image or per second cannot be written as input and output per 1M tokens, so those
changes carry a `media` part (`scripts/lib/notify-media.ts`, checked by
`worker/src/changes.ts`) with each moved rate already in words. They come from the
comparison `/changes/` uses, so a page and an email cannot disagree. A price that
moved without `provenance.lastChanged` is announced as our own correction. A
promotion is told apart from the price, which it does not move; one that ends by
date is told from 12:00 UTC the day after, and not while its row is flagged. Unlike
a text promotion, its end is not checked against the vendor's page first, so the
message gives only the vendor's stated date. The phone app's own picker lists text
models only, and saving there drops an image or video model followed on the website.

**A run that fails loses nothing.** The baseline is the last _successful_ run, so
a failed, cancelled or dropped run is caught up by the next one. The price sync
starts the workflow after publishing; the Worker's sync watch starts it at 09:17
UTC if the day has no successful run yet or the latest one failed, at 13:17 always
(yesterday's endings may be announced from noon), and at 19:17 if there has been
no successful run since noon. It needs `GITHUB_DISPATCH_TOKEN`; the workflow's own
schedule, at 12:43, is the backup. News already handed over by a run that then
failed is recognized by the Worker and not sent twice.

**Nothing is sent before the site agrees.** The job reads the live catalog and
waits up to 40 minutes for it to show every price in the message. If it never
does, the run fails and sends nothing. To see what a comparison would say:
`npx tsx scripts/notify-alerts.ts --dry-run --since <sha> --since-time <iso> --now <iso>`,
with `--to <sha>` to replay a past morning.

**Notification is triggered by a push to `main`, not by the sync job.** A change
that trips a sanity rule goes to a pull request first; notifying from the sync
job would have told people about numbers still sitting unmerged, and would have
missed changes a human reviewed and merged by hand.

**The weekly digest sends even in a quiet week.** A digest that only arrives
when something happened is indistinguishable from a digest that has quietly
broken, and being able to tell those apart is the whole point of this project.

---

## Operating notes

### Secrets

Generate with `cd worker && npx tsx scripts/keygen.ts`, or
`--out secrets.json` to write a file for `wrangler secret bulk` without the
values reaching the screen.

| Secret                  | Where                         | Notes                                              |
| ----------------------- | ----------------------------- | -------------------------------------------------- |
| `VAPID_PUBLIC_KEY`      | Worker                        | Served publicly by `/v1/config` — by design        |
| `VAPID_PRIVATE_KEY`     | Worker                        | **Not rotatable without cost** — see below         |
| `TOKEN_SECRET`          | Worker                        | Signs every email link                             |
| `TOKEN_SECRET_PREVIOUS` | Worker, optional              | The one before it, while its links are still about |
| `NOTIFY_SECRET`         | Worker **and** Actions secret | Must match exactly                                 |
| `EMAIL_API_TOKEN`       | Worker                        | Cloudflare token, Email Sending: Edit              |
| `TURNSTILE_SECRET_KEY`  | Worker                        | Its presence enables enforcement                   |

Rotating the VAPID pair invalidates **every push subscription already issued** —
the public key is baked into each one at subscribe time. Every subscriber goes
silently dead and has to opt in again. To change `TOKEN_SECRET`,
first set `TOKEN_SECRET_PREVIOUS` to the current value and keep it for a year:
every confirm, unsubscribe and preferences link already sent then keeps working.
Without it they all stop.

### Redeploy after changing secrets

Wrangler's versioned deploys mean a newly-added secret is not visible to the
running version. Run `npx wrangler deploy` afterwards and confirm with
`/health` — `push`, `tokenSecret` and `notifySecret` should all read `true`.

### Diagnosing

Two things watch this, and both file a GitHub issue that closes itself:

- **From inside**, once an hour (`worker/src/alarm.ts`): _Price alerts are not
  being delivered_. It covers a missing or refused email key (checked with
  Cloudflare without sending anything), push keys that do not match, messages
  waiting for over an hour, messages given up on or never answered about, and a
  Monday digest that never started. Confirmation and settings mail is left out:
  anybody can cause it with an invented address, which must not raise an alarm. It needs `GITHUB_DISPATCH_TOKEN` with Issues read/write.
- **From outside**, four times a day (`.github/workflows/service-health.yml`):
  _A hosted service is unhealthy_. It asks this Worker, the developer API and the
  app-update server, because nothing can report its own death.

`https://api.promptspend.dev/health` answers 503 when any of these is wrong, and
names it: a missing secret, a mismatched VAPID pair, an unreachable database, or
a queue that is not moving. A mismatched pair is the nastiest: it produces
valid-looking JWTs that every push service rejects, so it is checked explicitly
rather than inferred. `push` says what push has shown it can do, not whether it
is switched on: `working`, `failing` (the last alert reached nobody, which also
makes the answer 503) or `unproven` (no device on the list has ever taken a
message, which is no fault while nobody has signed up). `lastDelivered` gives the day each kind of message last
went out. It never says how many subscribers there are.

```bash
cd worker && npx wrangler tail
```

Each run logs what it sent, put back and gave up on, and why it stopped. No
address is ever logged.

### Scale

Nobody is left out however long the list: a run takes up to 1,500 messages and
the next one, five minutes later, carries on. Email goes before push, and among
devices those that have worked before go first, so junk sign-ups wait behind real
subscribers. Around 10,000 instant subscribers a change would take over half an
hour to reach everyone; that is the point to move to a Cloudflare Queue.

### What is deleted, and when

The four daily firings of the sync watch also clean up, whatever else happened:
unconfirmed sign-ups after six days (the promise is a week), used or expired
codes, abuse counters after two days, and the record of what was sent after a
year.

---

## Testing

```bash
cd worker && npm test
```

277 tests run inside workerd against a real D1, so the query layer
is exercised against genuine SQLite and the migrations are proved to apply. The
full subscribe → confirm → change preferences → unsubscribe lifecycle is
covered, as are signature rejection, replay rejection, CORS, and the SSRF
allowlist, and the morning sync watch (src/sync-watch.test.ts).

Not covered in CI: delivery through a real push service, and delivery of a real
email. Both cross a network boundary to a third party.

The first has a check of its own, to run after changing `worker/src/push/`,
`public/sw.js` or the sign-up:

```bash
npm run check:push
```

It runs this Worker on your machine with keys made up on the spot, subscribes a
real Chromium through the site's service worker, and passes only when both the
welcome message and a price change have been shown. The live service is never
contacted. Add `-- --chrome` to use the installed Chrome with an empty profile.
On a phone, "Send a test" in the alerts panel does the same job.

The second is proved by subscribing once after step 4 above.
