import { PRIVATE_BOX } from '@/lib/analytics/private-box';
import { useMemo, useState } from 'react';
import { BoxNote } from '@/components/BoxNote';
import {
  DEFAULT_SHARE_RECEIPT,
  parseShareReceipt,
  receiptEyebrow,
  renderShareReceiptSvg,
  shareReceiptFilename,
  type ShareReceiptData,
} from './shareReceipt';

type BuilderStatus = { kind: 'idle' | 'success' | 'error'; message: string };

const fields: { key: keyof ShareReceiptData; label: string }[] = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'estimatedTokens', label: 'Estimated tokens' },
  { key: 'currentModel', label: 'Current model' },
  { key: 'estimatedCost', label: 'Estimated cost' },
  { key: 'alternativeModel', label: 'Lower-cost model to test' },
  { key: 'alternativeCost', label: 'Alternative cost' },
  { key: 'priceDifference', label: 'Price difference' },
  { key: 'note', label: 'Assumption note' },
];

export function dispatchReceiptEvent(action: string) {
  window.dispatchEvent(new CustomEvent('promptspend:receipt', { detail: { action } }));
}

/**
 * The preview is a sample until the person replaces its usage figures. Derived
 * from the data, not stored, so editing the two sample fields by hand ends it
 * the same way an import does.
 */
export function isSampleReceipt(data: ShareReceiptData, sample = DEFAULT_SHARE_RECEIPT): boolean {
  return data.conversation === sample.conversation || data.estimatedTokens === sample.estimatedTokens;
}

async function svgToPngFile(data: ShareReceiptData, isExample: boolean): Promise<File> {
  const svg = renderShareReceiptSvg(data, isExample);
  const image = new Image();
  image.decoding = 'async';
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1500;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot create the image.');
  context.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('This browser could not export the image.');
  return new File([blob], shareReceiptFilename(isExample), { type: 'image/png' });
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

export function ShareReceiptBuilder({ example }: { example?: ShareReceiptData }) {
  const sample = example ?? DEFAULT_SHARE_RECEIPT;
  /** Null until something is typed or imported, so the sample can follow the live prices. */
  const [own, setData] = useState<ShareReceiptData | null>(null);
  const data = own ?? sample;
  const [assistantJson, setAssistantJson] = useState('');
  const [status, setStatus] = useState<BuilderStatus>({ kind: 'idle', message: '' });
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const previewRows = useMemo(() => fields.slice(0, 6), []);
  // An imported block replaces the whole sample, even when it happens to say
  // "47 visible turns" too, so it is never stamped as one.
  const [imported, setImported] = useState(false);
  const isExample = !imported && isSampleReceipt(data, sample);

  const importJson = () => {
    try {
      setData(parseShareReceipt(assistantJson));
      setImported(true);
      setStatus({ kind: 'success', message: 'Receipt imported. Review every field before sharing.' });
      dispatchReceiptEvent('share_imported');
    } catch (cause) {
      setStatus({
        kind: 'error',
        message: cause instanceof Error ? cause.message : 'The receipt could not be imported.',
      });
    }
  };

  const createFile = async (action: 'download' | 'share') => {
    setBusyAction(action);
    try {
      const file = await svgToPngFile(data, isExample);
      if (action === 'share' && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'My PromptSpend AI Receipt',
          text: 'I PromptSpent this conversation. Estimate, not invoice.',
        });
        setStatus({ kind: 'success', message: 'Share sheet opened.' });
        dispatchReceiptEvent('share_opened');
        return;
      }
      downloadFile(file);
      setStatus({
        kind: 'success',
        message:
          action === 'share' ? 'Sharing is unavailable here, so the PNG was downloaded.' : 'PNG downloaded.',
      });
      dispatchReceiptEvent(action === 'share' ? 'share_fallback_downloaded' : 'share_downloaded');
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setStatus({ kind: 'error', message: cause instanceof Error ? cause.message : 'Export failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="receipt-section share-builder" aria-labelledby="share-title">
      <div className="receipt-section__heading">
        <div>
          <p className="receipt-eyebrow">MAKE IT SHAREABLE</p>
          <h2 id="share-title">Turn the answer into a receipt.</h2>
        </div>
      </div>
      <p className="share-builder__intro">
        Paste the block at the end of the assistant&apos;s answer, check it, then save or share it as a
        picture. It is made in your browser and the receipt is not uploaded. Until you import your own result,
        the preview is an example, and its picture says so.
      </p>

      {/* Masked for Microsoft Clarity as a whole: the preview card and the edit
          fields repeat what was pasted (src/lib/analytics/clarity.ts). */}
      <div className="share-builder__grid" data-clarity-mask="true">
        <div className="share-builder__controls">
          <label htmlFor="receipt-json">
            <b>The assistant&apos;s receipt block</b>
          </label>
          <textarea
            {...PRIVATE_BOX}
            id="receipt-json"
            data-clarity-mask="true"
            value={assistantJson}
            onChange={(event) => setAssistantJson(event.target.value)}
            placeholder={'```promptspend-receipt\n{ "conversation": "47 visible turns", ... }\n```'}
          />
          <BoxNote />
          <button type="button" className="receipt-secondary-copy" onClick={importJson}>
            Import assistant result
          </button>

          <details className="share-builder__edit">
            <summary>Review or edit receipt fields</summary>
            <div className="share-builder__fields">
              {fields.map(({ key, label }) => (
                <label key={key}>
                  <span>{label}</span>
                  <input
                    {...PRIVATE_BOX}
                    value={data[key]}
                    maxLength={key === 'note' ? 180 : 90}
                    onChange={(event) => setData({ ...data, [key]: event.target.value })}
                  />
                </label>
              ))}
            </div>
          </details>
        </div>

        <article className="share-card" aria-label="Shareable PromptSpend receipt preview">
          <p className="share-card__brand">PROMPTSPEND</p>
          <p className="share-card__eyebrow">{receiptEyebrow(isExample)}</p>
          <h3>
            YOUR PROMPT
            <br />
            HAS A PRICE TAG.
          </h3>
          <dl>
            {previewRows.map(({ key, label }) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{data[key]}</dd>
              </div>
            ))}
          </dl>
          <p className="share-card__difference">
            <span>PRICE DIFFERENCE</span>
            <strong>{data.priceDifference}</strong>
          </p>
          <p className="share-card__note">{data.note}</p>
          <p className="share-card__url">PROMPTSPEND.COM</p>
        </article>
      </div>

      <div className="share-builder__actions">
        <button
          type="button"
          className="receipt-object__copy"
          disabled={busyAction !== null}
          onClick={() => void createFile('download')}
        >
          {busyAction === 'download' ? 'Creating PNG…' : 'Download PNG'}
        </button>
        <button
          type="button"
          className="receipt-secondary-copy"
          disabled={busyAction !== null}
          onClick={() => void createFile('share')}
        >
          {busyAction === 'share' ? 'Preparing share…' : 'Share receipt'}
        </button>
      </div>
      <p
        className={`share-builder__status${status.kind === 'error' ? ' share-builder__status--error' : ''}`}
        role={status.kind === 'error' ? 'alert' : 'status'}
        aria-live="polite"
      >
        {status.message}
      </p>
    </section>
  );
}
