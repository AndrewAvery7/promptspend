/**
 * Sending mail, behind an interface.
 *
 * The indirection earns its keep twice. It lets the whole feature ship and run
 * before a sending domain exists — `console` records what would have gone out,
 * so the flows are testable end to end without a single real message. And it
 * keeps the door open to a different provider: Cloudflare Email Sending is
 * $0.35 per thousand against Amazon SES's $0.10, which is irrelevant at a few
 * hundred subscribers and stops being irrelevant somewhere north of a hundred
 * thousand messages a month.
 */

import type { Env } from '../env';

export interface OutboundEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** RFC 8058 list headers, primarily. */
  headers?: Record<string, string>;
}

/**
 * Whose fault a failure is, because that decides who pays for it.
 *
 *   recipient  this address cannot receive mail: the only kind that counts
 *              against a subscriber
 *   busy       the provider is unwell or asks us to slow down
 *   rejected   the provider refused this one message
 *   service    the provider refuses us: an expired key, a paused account, a
 *              domain that is not set up. Every other message would fail too.
 */
export type EmailFailure = 'recipient' | 'busy' | 'rejected' | 'service';

export type EmailSendResult = { ok: true; id?: string } | { ok: false; reason: EmailFailure; detail: string };

/** Cloudflare's code for an address it will not send to after earlier bounces. */
const RECIPIENT_SUPPRESSED = 10205;

/** Long enough for a slow provider, short enough not to use up a whole run. */
const SEND_TIMEOUT_MS = 15_000;

export interface EmailTransport {
  readonly name: string;
  send(message: OutboundEmail): Promise<EmailSendResult>;
}

/** Cloudflare Email Sending, over the REST API. */
class CloudflareTransport implements EmailTransport {
  readonly name = 'cloudflare';

  constructor(
    private readonly accountId: string,
    private readonly apiToken: string,
    private readonly from: { address: string; name: string },
    private readonly replyTo: string,
  ) {}

  async send(message: OutboundEmail): Promise<EmailSendResult> {
    // One request per recipient, deliberately. Batching would put subscribers'
    // addresses in each other's headers, and every message carries its own
    // single-use unsubscribe link, so there is nothing to batch anyway.
    const body: Record<string, unknown> = {
      to: message.to,
      from: this.from,
      subject: message.subject,
      html: message.html,
      text: message.text,
    };
    if (this.replyTo) body.reply_to = this.replyTo;
    if (message.headers) body.headers = message.headers;

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/email/sending/send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        },
      );
    } catch (cause) {
      return { ok: false, reason: 'busy', detail: cause instanceof Error ? cause.name : 'network error' };
    }

    const payload = (await response.json().catch(() => null)) as SendResponse | null;

    if (response.ok) {
      // A bounce arrives inside a *successful* response.
      const bounced = payload?.result?.permanent_bounces ?? [];
      if (bounced.some((address) => address.toLowerCase() === message.to.toLowerCase())) {
        return { ok: false, reason: 'recipient', detail: 'permanent bounce' };
      }
      return { ok: true, id: payload?.result?.id };
    }

    // Provider response bodies can echo recipient addresses or message
    // content. The status and the numeric codes are enough to classify a
    // failure, and are all that is ever logged.
    const codes = (payload?.errors ?? []).map((error) => error?.code).filter(Number.isInteger);
    const detail = `HTTP ${response.status}${codes.length > 0 ? ` code ${codes.join(', ')}` : ''}`;
    return { ok: false, reason: failureFor(response.status, codes), detail };
  }
}

interface SendResponse {
  result?: { id?: string; permanent_bounces?: string[] };
  errors?: { code?: number }[];
}

function failureFor(status: number, codes: (number | undefined)[]): EmailFailure {
  if (codes.includes(RECIPIENT_SUPPRESSED)) return 'recipient';
  if (status === 429 || status >= 500) return 'busy';
  if (status === 401 || status === 403 || status === 404 || status === 409) return 'service';
  return 'rejected';
}

/**
 * Development and pre-domain transport.
 *
 * Writes a compact record of the message to the log. Bodies are omitted — they
 * are long, and the reason to look at this is to confirm that the right address
 * would get the right subject with a working unsubscribe header.
 */
class ConsoleTransport implements EmailTransport {
  readonly name = 'console';

  async send(message: OutboundEmail): Promise<EmailSendResult> {
    console.log(
      JSON.stringify({
        transport: 'console',
        recipient: '[redacted]',
        subject: message.subject,
        listUnsubscribe: message.headers?.['List-Unsubscribe'],
        textBytes: message.text.length,
        htmlBytes: message.html.length,
      }),
    );
    return { ok: true, id: 'console' };
  }
}

export function createTransport(env: Env): EmailTransport {
  if (env.EMAIL_TRANSPORT === 'cloudflare') {
    if (!env.EMAIL_API_TOKEN) {
      throw new Error('EMAIL_TRANSPORT is "cloudflare" but EMAIL_API_TOKEN is not set');
    }
    return new CloudflareTransport(
      env.CLOUDFLARE_ACCOUNT_ID,
      env.EMAIL_API_TOKEN,
      { address: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
      env.EMAIL_REPLY_TO,
    );
  }
  if (env.EMAIL_TRANSPORT === 'console') return new ConsoleTransport();
  throw new Error(`Unsupported EMAIL_TRANSPORT value: ${env.EMAIL_TRANSPORT || '(empty)'}`);
}
