import { ReceiptObject } from './ReceiptObject';
import type { ExampleReceipt } from './exampleReceipt';
import type { ReactNode } from 'react';

export type CopyState = 'idle' | 'copied' | 'failed';

/**
 * The top of the page: what it does, how, and what you get.
 *
 * On its own, and free of `@/config`, because the build draws it too
 * (`ReceiptShell.tsx`): one component, so what is painted first and what
 * replaces it are the same.
 */
export function ReceiptHero({
  example,
  status,
  copyState,
  onCopy,
}: {
  example: ExampleReceipt | null;
  /** The line under the steps: where the prices come from and how fresh they are. */
  status: ReactNode;
  copyState: CopyState;
  onCopy: () => void;
}) {
  return (
    <section className="receipt-hero" aria-labelledby="receipt-heading">
      <div className="receipt-hero__copy">
        <p className="receipt-eyebrow">PROMPTSPEND IT</p>
        <h1 id="receipt-heading">See what an AI chat cost you.</h1>
        <p className="receipt-hero__lead">
          Copy one instruction into a chat you’ve already had. The assistant fills in a receipt with the
          models used, the token counts and the price.
        </p>
        <ol className="receipt-steps">
          <li>
            <span>1</span>
            <p>
              <b>Copy the receipt.</b> Read every instruction first: nothing is concealed.
            </p>
          </li>
          <li>
            <span>2</span>
            <p>
              <b>Paste it after your conversation.</b> The assistant reviews only the visible exchange before
              it.
            </p>
          </li>
          <li>
            <span>3</span>
            <p>
              <b>Get an honest estimate.</b> Unknown model, hidden usage, or unavailable pricing stays
              unknown.
            </p>
          </li>
        </ol>
        {status}
      </div>

      <div className="receipt-hero__object">
        <ReceiptObject example={example} onCopy={onCopy} copyState={copyState} />
        <p
          className={`receipt-copy-status${copyState === 'failed' ? ' receipt-copy-status--error' : ''}`}
          role={copyState === 'failed' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {copyState === 'copied' && 'Copied. Paste it into ChatGPT, Claude, Gemini, or another assistant.'}
          {copyState === 'failed' &&
            'Clipboard access failed. Select and copy the visible instructions below.'}
        </p>
      </div>
    </section>
  );
}

/** While the price list is on its way. The build draws this one. */
export function CheckingPrices() {
  return (
    <p className="receipt-catalog-status" role="status">
      <span className="receipt-status-dot" /> Checking today&apos;s prices…
    </p>
  );
}
