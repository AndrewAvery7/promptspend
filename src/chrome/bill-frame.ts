/**
 * The bill checker itself, inside the sealed frame that `bill-check.ts` makes
 * (which says why). Everything that shows or takes something of the visitor's
 * is drawn here and nowhere else.
 *
 * Keep it that way: no import that measures or stores anything, no link that
 * carries an answer away, and nothing about the bill in a message to the page.
 */
import { loadCatalog, type Catalog } from '@/lib/pricing/catalog';
import { answer } from '@/lib/usage/answer';
import { HEIGHT_STEP, type FromFrame, type ToFrame } from '@/lib/usage/frame-messages';
import type { BillReport, BillTable } from '@/lib/usage/report';
import { BILL_SAMPLE } from '@/lib/usage/sample';

/** Masked for Clarity as well, in case it ever runs where this is drawn. */
export const BILL_FORM = `<form id="bc-form" class="card tc bc" data-clarity-mask="true">
  <label for="bc-text" class="tc-label">Your usage</label>
  <textarea id="bc-text" class="tc-text" data-clarity-mask="true" rows="8" spellcheck="false" autocomplete="off" aria-describedby="bc-help" placeholder="Paste the export here, or drop the file on this box"></textarea>
  <p id="bc-help" class="muted small">Reads the CSV from OpenAI or the Claude Console, the JSON from ccusage, or a table with the columns model, input, cached and output. From Excel, save the sheet as CSV first.</p>
  <label for="bc-file" class="tc-label">Or choose the file</label>
  <input id="bc-file" class="bc-file" type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" />
  <div class="ie-inputs">
    <label class="ie-field"><span>What you were charged (optional)</span><input id="bc-billed" data-clarity-mask="true" inputmode="decimal" autocomplete="off" placeholder="$" /></label>
    <label class="ie-field"><span>Days it covers (optional)</span><input id="bc-days" data-clarity-mask="true" inputmode="numeric" autocomplete="off" placeholder="Read from the file if it has dates" /></label>
  </div>
  <p class="bc-actions">
    <button type="submit" class="copy-btn bc-check">Check the bill</button>
    <button type="button" id="bc-example" class="copy-btn">Try an example</button>
  </p>
</form>
<div id="bc-result" data-clarity-mask="true" aria-live="polite"></div>`;

export function initBillFrame(doc: Document, prices: () => Promise<Catalog>): void {
  doc.body.innerHTML = BILL_FORM;
  const text = doc.getElementById('bc-text') as HTMLTextAreaElement;
  const form = doc.getElementById('bc-form') as HTMLFormElement;
  const file = doc.getElementById('bc-file') as HTMLInputElement;
  const out = doc.getElementById('bc-result')!;

  const prompt = text.placeholder;
  const typed = (id: string): string => (doc.getElementById(id) as HTMLInputElement).value;
  const say = (message: string): void => out.replaceChildren(element(doc, 'p', message));

  /** A big export would freeze a text box, so a chosen file is kept beside it. */
  let chosen: string | null = null;

  async function check(): Promise<void> {
    say('Checking…');
    // A year's export takes a second or two to read. Let the word show first.
    await new Promise((resolve) => setTimeout(resolve, 30));
    const reply = await answer(
      { usage: chosen ?? text.value, billed: typed('bc-billed'), days: typed('bc-days') },
      prices,
    );
    if ('problem' in reply) say(reply.problem);
    else out.replaceChildren(...drawn(doc, reply.report));
  }

  function setSource(name: string | null, content: string | null): void {
    chosen = content;
    text.placeholder = name === null ? prompt : `Using ${name}. Type here to use pasted text instead.`;
  }

  async function read(picked: File | undefined): Promise<void> {
    if (!picked) return;
    const content = await picked.text();
    text.value = '';
    setSource(picked.name, content);
    await check();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void check();
  });
  text.addEventListener('input', () => {
    setSource(null, null);
    file.value = '';
  });
  file.addEventListener('change', () => void read(file.files?.[0]));
  // Emptied when it is opened again, so choosing the same file checks it again
  // and the box goes on naming the file until then.
  file.addEventListener('click', () => (file.value = ''));
  form.addEventListener('dragover', (event) => event.preventDefault());
  form.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    file.files = event.dataTransfer.files;
    void read(event.dataTransfer.files[0]);
  });
  doc.getElementById('bc-example')!.addEventListener('click', () => {
    setSource(null, null);
    file.value = '';
    text.value = BILL_SAMPLE;
    void check();
  });
}

/** Text only: a model's name comes from somebody's file and is never markup. */
function element(doc: Document, tag: string, text: string, className = ''): HTMLElement {
  const el = doc.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

function drawn(doc: Document, report: BillReport): HTMLElement[] {
  return [
    element(doc, 'h2', report.heading),
    ...(report.verdict === null ? [] : [element(doc, 'p', report.verdict, 'bc-verdict')]),
    ...report.facts.map((fact) => element(doc, 'p', fact)),
    ...report.tables.map((table) => drawnTable(doc, table)),
    ...report.notes.map((note) => element(doc, 'p', note, 'muted small')),
  ];
}

function drawnTable(doc: Document, { caption, head, rows }: BillTable): HTMLElement {
  const wrap = element(doc, 'div', '', 'card tablewrap');
  wrap.tabIndex = 0;
  const table = doc.createElement('table');
  table.append(element(doc, 'caption', caption, 'cap'));
  // Amounts line up on the right, as on the other tables; anything in words wraps.
  const amount = (at: number): boolean => rows.every((cells) => /^(?:under )?[$\d]/.test(cells[at]!));
  const row = (tag: string, cells: string[]): HTMLElement => {
    const tr = doc.createElement('tr');
    tr.append(...cells.map((text, at) => element(doc, tag, text, amount(at) ? 'num' : '')));
    if (tag === 'th') for (const cell of tr.children) cell.setAttribute('scope', 'col');
    return tr;
  };
  const [thead, tbody] = [doc.createElement('thead'), doc.createElement('tbody')];
  thead.append(row('th', head));
  tbody.append(...rows.map((cells) => row('td', cells)));
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

/** Talk to the page: ask for the prices, follow its colors, and tell it how tall to make the frame. */
function connect(doc: Document, win: Window): () => Promise<Catalog> {
  const page = doc.body.dataset.page!;
  const tell = (message: FromFrame): void => win.parent.postMessage(message, page);
  let arrived: ((prices: string | null) => void) | undefined;
  let catalog: Promise<Catalog> | undefined;

  const ask = (): Promise<Catalog> => {
    const text = new Promise<string | null>((resolve) => (arrived = resolve));
    tell({ bill: 'prices?' });
    const asked = text.then((prices) => {
      if (prices === null) throw new Error('no prices');
      return loadCatalog('', undefined, {
        pricing: Promise.resolve(new Response(prices)),
        health: Promise.resolve(new Response(null, { status: 404 })),
      });
    });
    // Asked for again by the next check. Said only when somebody checks a bill.
    asked.catch(() => (catalog = undefined));
    return asked;
  };

  win.addEventListener('message', (event: MessageEvent<ToFrame>) => {
    if (event.source !== win.parent) return;
    if (event.data.bill === 'prices') arrived?.(event.data.prices);
    else Object.assign(doc.documentElement.dataset, event.data.look);
  });

  let told = 0;
  new ResizeObserver(() => {
    const height = Math.ceil(doc.body.getBoundingClientRect().height / HEIGHT_STEP) * HEIGHT_STEP;
    if (height !== told) tell({ bill: 'height', height: (told = height) });
  }).observe(doc.body);

  catalog = ask();
  return () => (catalog ??= ask());
}

// Only in the frame: a test calls `initBillFrame` with prices of its own.
if (typeof document !== 'undefined' && document.body.classList.contains('bc-doc'))
  initBillFrame(document, connect(document, window));
