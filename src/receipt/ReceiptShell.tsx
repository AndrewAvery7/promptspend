import { Header } from '@/components/Header';
import { Ticker } from '@/components/Ticker';
import type { Catalog } from '@/lib/pricing/catalog';
import { CheckingPrices, ReceiptHero } from './ReceiptHero';
import { exampleReceipt } from './exampleReceipt';

/**
 * The top of the PromptSpend It page as the build draws it, so its headline is
 * on screen with the page and not after its script: Google's phone test had it
 * at 3.2 s, against a 2.5 s line. The live page is drawn beside it and takes its
 * place in one frame, as on the home page (`HomeShell.tsx`, `static-shell.ts`).
 */
export function ReceiptShell({ base, catalog, asOf }: { base: string; catalog: Catalog; asOf: Date }) {
  const none = () => undefined;
  return (
    <>
      <Ticker catalog={catalog} asOf={asOf} />
      <Header
        base={base}
        view={null}
        current="receipt"
        onView={none}
        pricesChangedOn={catalog.pricesLastChanged()}
        sourcesCheckedOn={catalog.sourcesLastChecked()}
        degraded={catalog.health?.outcome === 'degraded'}
        tourActive={false}
        tourPulse={false}
        onTour={none}
        onCommandPalette={none}
        theme="light"
        accent="cobalt"
        canvas="cool"
        onTheme={none}
        onAccent={none}
        onCanvas={none}
      />
      <main id="receipt-main">
        <ReceiptHero
          example={exampleReceipt(catalog, asOf)}
          status={<CheckingPrices />}
          copyState="idle"
          onCopy={none}
        />
      </main>
    </>
  );
}
