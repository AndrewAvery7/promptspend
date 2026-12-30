/**
 * The bill checker's page script: `/check-a-bill/`.
 *
 * Everything happens in this browser. The file is read here and checked in a
 * worker (`src/lib/usage/worker.ts`); nothing about the bill is sent, stored
 * or put in the address.
 */
import type { BillReport, BillTable } from '@/lib/usage/report';
import type { BillReply, BillRequest } from '@/lib/usage/worker';

let worker: Worker | undefined;

function inWorker(request: BillRequest): Promise<BillReply> {
  worker ??= new Worker(new URL('../lib/usage/worker.ts', import.meta.url), {
    type: 'module',
    name: 'bill-check',
  });
  return new Promise((resolve, reject) => {
    worker!.onmessage = (event: MessageEvent<BillReply>) => resolve(event.data);
    worker!.onerror = () => {
      worker = undefined;
      reject(new Error('worker'));
    };
    worker!.postMessage(request);
  });
}

export function initBillCheck(doc: Document = document, ask = inWorker): void {
  const text = doc.getElementById('bc-text') as HTMLTextAreaElement | null;
  const form = doc.getElementById('bc-form') as HTMLFormElement | null;
  const file = doc.getElementById('bc-file') as HTMLInputElement | null;
  const out = doc.getElementById('bc-result');
  if (!text || !form || !file || !out) return;
  doc.getElementById('bc-needs-js')?.remove();
  form.hidden = false;

  const prompt = text.placeholder;
  const typed = (id: string): string => (doc.getElementById(id) as HTMLInputElement | null)?.value ?? '';
  const say = (message: string): void => {
    out.replaceChildren(element(doc, 'p', message));
  };

  /** A big export would freeze a text box, so a chosen file is kept beside it. */
  let chosen: string | null = null;

  async function check(): Promise<void> {
    say('Checking…');
    try {
      const reply = await ask({
        usage: chosen ?? text!.value,
        billed: typed('bc-billed'),
        days: typed('bc-days'),
        prices: `${form!.dataset.base}data/pricing.json`,
      });
      if ('problem' in reply) say(reply.problem);
      else out!.replaceChildren(...drawn(doc, reply.report));
    } catch {
      say('The check could not start in this browser. Reload the page and try again.');
    }
  }

  function setSource(name: string | null, content: string | null): void {
    chosen = content;
    text!.placeholder = name === null ? prompt : `Using ${name}. Type here to use pasted text instead.`;
  }

  async function read(picked: File | undefined): Promise<void> {
    if (!picked) return;
    const content = await picked.text();
    text!.value = '';
    setSource(picked.name, content);
    await check();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void check();
  });
  text.addEventListener('input', () => setSource(null, null));
  // Emptied, so choosing the same file again checks it again.
  file.addEventListener('change', () => void read(file.files?.[0]).then(() => (file.value = '')));
  form.addEventListener('dragover', (event) => event.preventDefault());
  form.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    void read(event.dataTransfer.files[0]);
  });
  doc.getElementById('bc-example')?.addEventListener('click', () => {
    setSource(null, null);
    text.value = doc.getElementById('bc-sample')?.textContent ?? '';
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
  const amount = (at: number): boolean => rows.every((cells) => /^[$\d]/.test(cells[at]!));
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

if (typeof document !== 'undefined') initBillCheck();
