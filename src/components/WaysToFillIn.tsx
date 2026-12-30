import { PRIVACY_URL } from '@/config';

/** The note that opens step 2. */
export function WaysToFillIn() {
  return (
    <p className="note">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--info)"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </svg>
      <span>
        <b>Two ways to fill this in:</b> drag the <b>sliders</b> to sketch rough sizes, or switch a field to{' '}
        <b>Paste text</b> and drop in your real prompt — the token count and every model&apos;s cost update
        live as you type. Pasted text stays in your browser. The numbers you enter are kept in the page
        address, which Google, Microsoft, Meta, LinkedIn and sometimes Ahrefs receive:{' '}
        <a href={PRIVACY_URL}>what each one gets</a>.
      </span>
    </p>
  );
}
