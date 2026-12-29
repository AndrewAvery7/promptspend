# When something breaks

One page for a bad day. Each section says how you notice, what to do and what is
lost. Commands are PowerShell, from a checkout of `main`, with `wrangler` signed
in to the Cloudflare account that holds the Workers (`npx.cmd wrangler whoami`).

**Not rehearsed yet.** The commands are from Cloudflare's, Expo's and npm's own
documentation and match this repository's names, but nobody has run a restore
against the live database. Rehearse it once on a copy.

Where problems show up first: the GitHub issue "A hosted service is unhealthy",
and <https://promptspend.dev/status>.

## A Worker deploy went wrong

`api/` is promptspend.dev, `worker/` is the alerts service, `updates/` is the
app-update server. Go back to the version before:

```powershell
Set-Location api          # or worker, or updates
npm.cmd ci
npx.cmd wrangler deployments list
npx.cmd wrangler rollback
```

Then revert the pull request, or the next merge deploys the fault again. A
rollback does not undo a database migration: an older alerts Worker must still
work with the newer tables, so migrations here only add.

## The alerts database is damaged

It holds the subscribers (`promptspend-alerts`). Cloudflare keeps every change
for 30 days on a paid plan, 7 on the free one, so it can be put back to a minute
before the damage. Write down the bookmark the first command prints: it is the
way back if the restore was a mistake.

```powershell
Set-Location worker
npm.cmd ci
npx.cmd wrangler d1 time-travel info promptspend-alerts
npx.cmd wrangler d1 time-travel restore promptspend-alerts --timestamp 2026-12-29T15:00:00Z
```

Lost: sign-ups, unsubscribes and choices made after that minute. Someone who
unsubscribed in the gap would be mailed again, so check the unsubscribes of that
period before the next send. A deleted database can be brought back within 7
days with Cloudflare's own tool, `cf d1 undelete <database id>` (the ID is in
`worker/wrangler.jsonc`). Beyond those windows there is no other copy today.

## A Cloudflare key leaked

1. Cloudflare dashboard, **My Profile → API Tokens**: **Roll** the key. The old
   one stops working at once.
2. Put the new one in the repository secret `CLOUDFLARE_API_TOKEN`
   ([AUTOMATION.md](AUTOMATION.md) lists the permissions it should have).
3. `npx.cmd wrangler deployments list` in each Worker folder: every deployment
   should match a run of the deploy workflow. Roll back any that does not.
4. Rotate the alerts Worker's own secrets if the key could deploy it, because
   code it deployed could have read them ([ALERTS.md](ALERTS.md)).

## The app-update signing key is lost

Phones keep working and prices keep updating; only code updates stop. Restore the
key from the password manager. If that copy is gone too, make a new pair
([MOBILE_OTA_UPDATES.md](MOBILE_OTA_UPDATES.md), "Regenerating"), raise the app
version and send a store release with the new certificate. Phones on older
versions can never get an over-the-air update again; they need the store one.

## The app-update signing key leaked, or a live update does not verify

1. Stop it being served: delete `releases/<version>/ios.json` and
   `releases/<version>/android.json` from the R2 bucket `promptspend-updates`.
   Phones then keep the code they have.
2. If the key is still yours alone, publish `--rollback` so phones that took the
   bad update return to the store build.
3. Roll the Cloudflare key as above: changing what is served needs it.
4. If the signing key leaked, a new pair and a store release are the only cure:
   every installed build trusts the old key until it is updated.

## The website is down or wrong

It is static, served by GitHub Pages through Cloudflare. Revert the pull request;
the deploy takes about ten minutes. If Pages itself is down, wait: the apps and
the API keep the last catalog they read. Domains and certificates:
[DOMAINS.md](DOMAINS.md).

## An npm or marketplace release is bad

`npm deprecate "@promptspend/mcp@<version>" "Use <good version>"`, then publish
a fixed version. Within 72 hours `npm unpublish @promptspend/mcp@<version>` also
works. If somebody else published it, remove their access and every token on
npmjs.com first.
