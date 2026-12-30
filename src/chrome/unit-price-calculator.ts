/**
 * The calculator on `/speech-to-text/`, `/text-to-speech/` and `/reranking/`.
 *
 * The page is drawn with a bill beside every price for its opening figures.
 * Each row carries its own price, so this works the bills out again as the
 * figures change and puts the cheapest first. It fetches nothing, sends
 * nothing and stores nothing.
 */
import { formatMoney } from '@/lib/engine/format';
import { billsFor, DEFAULT_USAGE, laterText, ratePrice, type UnitPrice, type Usage } from '@/lib/unit-prices';

/** A typed figure as a whole number; anything unreadable or negative is zero. */
export function figureOf(value: string): number {
  const figure = Math.round(Number(value));
  return Number.isFinite(figure) && figure > 0 ? Math.min(figure, 1e12) : 0;
}

type Row = Pick<UnitPrice, 'rate' | 'later' | 'ends'> & { tr: HTMLTableRowElement };

export function initUnitPriceCalculator(doc: Document = document, now: Date = new Date()): void {
  const calculator = doc.querySelector<HTMLElement>('.up-calculator');
  if (!calculator) return;
  const inputs = [...calculator.querySelectorAll<HTMLInputElement>('input[name]')];
  const day = now.toISOString().slice(0, 10);
  const lists = [...doc.querySelectorAll<HTMLElement>('.up-list')].map((list) => ({
    what: list.dataset.what ?? '',
    body: list.querySelector('tbody')!,
    rows: [...list.querySelectorAll<HTMLTableRowElement>('tr[data-row]')].map((tr): Row => ({
      ...(JSON.parse(tr.dataset.row!) as Omit<Row, 'tr'>),
      tr,
    })),
  }));

  const redraw = (): void => {
    const usage: Usage = { ...DEFAULT_USAGE };
    for (const input of inputs) usage[input.name as keyof Usage] = figureOf(input.value);
    const cheapest: string[] = [];
    for (const { what, body, rows } of lists) {
      const bills = billsFor(rows, usage, day);
      for (const { row, rate, usd, working } of bills) {
        row.tr.querySelector('.up-rate')!.textContent = ratePrice(rate);
        row.tr.querySelector('.up-bill')!.textContent = formatMoney(usd);
        row.tr.querySelector('.up-working')!.textContent = working;
        // Empty from the day itself, even on a page built before it.
        const later = row.tr.querySelector<HTMLElement>('.up-later');
        if (later) later.textContent = laterText(row, usage, day, later.dataset.from ?? '');
      }
      body.replaceChildren(...bills.map(({ row }) => row.tr));
      const [first, ...rest] = bills;
      const ties = rest.filter((bill) => formatMoney(bill.usd) === formatMoney(first!.usd)).length;
      if (first && first.usd > 0)
        cheapest.push(
          `Cheapest for ${what}: ${first.row.tr.querySelector('.r-name')!.textContent!.trim()} from ${first.row.tr.querySelector('.r-sub')!.textContent}, ${formatMoney(first.usd)} a month${ties ? `, and ${ties} more at that price` : ''}.`,
        );
    }
    calculator.querySelector('.up-status')!.textContent = cheapest.join(' ');
  };

  for (const input of inputs) input.addEventListener('input', redraw);
  calculator.querySelector('.ie-needs-js')?.setAttribute('hidden', '');
  redraw();
}

if (typeof document !== 'undefined') initUnitPriceCalculator();
