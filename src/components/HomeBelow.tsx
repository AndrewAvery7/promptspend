import type { ReactNode } from 'react';
import type { Catalog } from '@/lib/pricing/catalog';
import { NAV_LABELS } from '@/lib/links';
import { AdoptionStrip } from './AdoptionStrip';
import { Provenance } from './Provenance';

/**
 * The home page's supporting blocks: where the prices come from, where else
 * they can be used, and what PromptSpend works with.
 *
 * They were above the calculator until December 2026, which put it more than a
 * screen down. They sit under it now, and the hero carries their gist in one
 * line. The build draws them into the page's HTML too (`HomeShell`), so a
 * visitor without scripts and a crawler still get every word.
 *
 * `base` is a prop, not an import of `@/config`, for the reason `EstimateHero`
 * gives.
 */
export function HomeBelow({
  base,
  catalog,
  onOpenData,
  children,
}: {
  base: string;
  catalog: Catalog;
  onOpenData: () => void;
  /** Drawn last, so the buttons above keep their places in the pre-drawn page (`early-clicks.ts`). */
  children?: ReactNode;
}) {
  return (
    <div className="home-below">
      <Provenance catalog={catalog} onOpenData={onOpenData} />
      <section className="hero__aside" aria-labelledby="hero-aside-title">
        <p className="hero__aside-eyebrow">Beyond the browser</p>
        <h2 className="hero__aside-title" id="hero-aside-title">
          The same numbers, where you work
        </h2>
        <p>The same prices, carrying the same source and confirmation date, are also here:</p>
        {/* A list of what exists, not a menu of commands. Every install route
            lives together on Data & Alerts, where there is room to give each a
            command, a link and the reason to pick it.

            `role="list"` because `list-style: none` strips list semantics in
            Safari, and a list is worth announcing as one. */}
        <ul className="hero__aside-list" role="list">
          {/* First because it is the one route here that needs no editor,
              terminal or AI assistant. */}
          <li>
            <b>iPhone &amp; Android apps</b> — the estimator in your pocket,{' '}
            <a href={`${base}app/`}>free on both stores</a>
          </li>
          <li>
            <b>{NAV_LABELS.receipt}</b> — bring current prices into an AI chat you&apos;ve already had
          </li>
          <li>
            <b>MCP server</b> — for Claude Code, Grok Build and Windsurf
          </li>
          <li>
            <b>VS&nbsp;Code extension</b> — the rate on the line of code that names the model
          </li>
          <li>
            <b>Open VSX</b> — the same extension, for Grok Build, Windsurf and VSCodium
          </li>
          <li>
            <b>Pricing API</b> — keyless and CORS-open, as JSON or CSV
          </li>
        </ul>
        <p className="hero__aside-note">
          <button type="button" className="linklike" onClick={onOpenData}>
            How to install each &rarr;
          </button>
        </p>
      </section>
      <AdoptionStrip base={base} />
      {children}
    </div>
  );
}
