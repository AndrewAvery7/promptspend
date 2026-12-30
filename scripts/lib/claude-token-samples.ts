/**
 * The fixed texts scripts/check-claude-token-ratio.ts has counted.
 *
 * Do not edit them: the same text every month is what makes one month's count
 * comparable with the next. A test holds their fingerprint. All were written for
 * this file, so nothing here belongs to anybody else.
 *
 * Template strings, not text files: JavaScript reads every line break in one as a
 * single character, so a Windows checkout sends exactly what Linux does.
 */
export interface TokenSample {
  id: 'prose' | 'code' | 'chinese' | 'json';
  name: string;
  /**
   * The calculator number this text tests, or null when it is only shown. The
   * catalog says `charsPerToken` is an average for English prose, so prose is what
   * it is judged on. `cjkCharsPerToken` is judged on text that is all Chinese.
   */
  judges: 'charsPerToken' | 'cjkCharsPerToken' | null;
  text: string;
}

const PROSE = `
The ferry left the harbor a little after six, while the streetlights along the pier were still on. Most of the passengers were commuters who had made the crossing so many times that they no longer looked at the water. They read, or slept, or stood in line for coffee and talked about the weather, which had been unusually warm for the end of October.

Marta had taken the job on the mainland because it paid better, and because her sister had told her that a person who never leaves an island begins to believe that the whole world is an island. She was not sure that was true. What she had noticed, after three months, was that the trip gave her forty minutes twice a day when nobody could ask her for anything, and that she had started to protect those minutes the way other people protect a savings account.

Thank you for getting in touch about your recent order. I am sorry that the package arrived damaged, and I understand how frustrating that must have been when you needed it for the weekend. We have already sent a replacement by express delivery, and it should reach you by Thursday. You do not need to return the broken item. If anything else is wrong when the new one arrives, please reply to this message and it will come straight to me.

The committee reviewed three proposals for the old library building. The first would turn it into apartments, the second would keep the ground floor open to the public and rent the rest as offices, and the third would restore it as a library with longer hours and a smaller collection. Members agreed that the roof has to be repaired before winter whichever plan is chosen. The estimate for that work was higher than expected, mainly because the original slate is no longer made and a close match has to be ordered from another country. A decision is expected in the spring.

You are a helpful assistant for a small travel company. Answer questions about bookings, luggage and changes to a trip in a friendly and direct way. If you do not know the answer, say so and offer to pass the question to a member of the team. Never promise a refund, and never guess at a price. Keep each reply under five sentences unless the customer asks for more detail.

Bread is mostly a matter of patience. Mix the flour, water, salt and yeast until no dry patches remain, then cover the bowl and leave it alone for an hour. The dough will look rough at first and smooth later, without much help from you. Fold it over itself a few times, let it rest again, and shape it gently so that the air stays inside. Bake it in a very hot oven until the crust is darker than you think it should be, and wait until it is cool before you cut it.
`;

const CODE = `
import { readFile } from 'node:fs/promises';

export interface Invoice {
  id: string;
  customerId: string;
  lines: { sku: string; quantity: number; unitPrice: number }[];
  issuedAt: Date;
  paid: boolean;
}

/** Sum of every line, rounded to whole cents. */
export function invoiceTotal(invoice: Invoice): number {
  const total = invoice.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  return Math.round(total * 100) / 100;
}

export async function loadInvoices(path: string): Promise<Invoice[]> {
  const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!Array.isArray(raw)) {
    throw new TypeError('expected a list of invoices in ' + path);
  }
  return raw.map((row) => ({ ...row, issuedAt: new Date(row.issuedAt) }));
}

export function overdue(invoices: readonly Invoice[], now = new Date(), days = 30): Invoice[] {
  const limit = now.getTime() - days * 24 * 60 * 60 * 1000;
  return invoices
    .filter((invoice) => !invoice.paid && invoice.issuedAt.getTime() < limit)
    .sort((a, b) => a.issuedAt.getTime() - b.issuedAt.getTime());
}

# ---- report.py ----
import csv
from collections import defaultdict
from dataclasses import dataclass


@dataclass(frozen=True)
class Reading:
    station: str
    hour: int
    celsius: float


def read_rows(path):
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if row["celsius"] == "":
                continue
            yield Reading(row["station"], int(row["hour"]), float(row["celsius"]))


def daily_range(readings):
    seen = defaultdict(list)
    for reading in readings:
        seen[reading.station].append(reading.celsius)
    return {name: max(values) - min(values) for name, values in seen.items() if len(values) > 1}


if __name__ == "__main__":
    for station, spread in sorted(daily_range(read_rows("readings.csv")).items()):
        print(f"{station:<20} {spread:5.1f}")

-- ---- orders.sql ----
SELECT c.region, COUNT(*) AS orders, SUM(o.total_cents) / 100.0 AS revenue
FROM orders AS o
JOIN customers AS c ON c.id = o.customer_id
WHERE o.created_at >= '2026-01-01' AND o.status <> 'cancelled'
GROUP BY c.region
HAVING COUNT(*) > 10
ORDER BY revenue DESC;
`;

/** Chinese characters and Chinese punctuation only: no spaces, digits or line breaks. */
const CHINESE = [
  '清晨六点刚过，渡船离开了港口，码头上的路灯还亮着。船上的乘客大多是每天往返的上班族，他们走这条路线太多次了，已经不再去看海水。有人看书，有人睡觉，也有人排队买咖啡，聊着今年十月底格外温暖的天气。',
  '她接受了对岸的工作，因为那里的薪水更高，也因为姐姐告诉她，一个从来不离开小岛的人，会慢慢以为整个世界都是一座岛。她不确定这句话对不对。三个月以后她发现，这段路程每天给了她两次安静的时间，没有人会来打扰她，而她也开始像保护存款一样保护这些时间。',
  '感谢您联系我们。很抱歉您收到的包裹有损坏，我们理解这给您带来了不便。我们已经用快递寄出了新的商品，预计星期四之前可以送到。损坏的商品不需要寄回。如果新的商品还有任何问题，请直接回复这封邮件，我会亲自处理。',
  '委员会讨论了旧图书馆大楼的三个方案。第一个方案是改建成公寓，第二个方案是保留一楼向公众开放，其余部分作为办公室出租，第三个方案是恢复图书馆，延长开放时间，但是减少藏书。大家一致认为，无论选择哪个方案，屋顶都必须在冬天之前修好。维修费用比预期的要高，主要是因为原来的石板已经停产，需要从国外订购相近的材料。最终决定预计在明年春天公布。',
  '你是一家小型旅行社的客服助手。请用友好、直接的语气回答有关预订、行李和行程变更的问题。如果不知道答案，请如实说明，并表示可以把问题转给同事。不要承诺退款，也不要猜测价格。除非客户希望了解更多细节，否则每次回答不要超过五句话。',
  '做面包最需要的是耐心。把面粉、水、盐和酵母混合均匀，盖上碗，放置一个小时。面团一开始看起来很粗糙，后来会自己变得光滑。把它折叠几次，再休息一会儿，然后轻轻整形，让空气留在里面。用很热的烤箱烘烤，直到外皮的颜色比你想象的更深，等它完全冷却以后再切开。',
].join('');

const JSON_MIXED = `
{
  "ticket": "SUP-20418",
  "opened": "2026-03-14T09:26:53Z",
  "customer": { "id": 88213, "plan": "team", "locale": "en-US", "seats": 14 },
  "tags": ["billing", "duplicate-charge", "priority:high"],
  "messages": [
    { "from": "customer", "text": "Hi, I was charged twice for March. Both charges are $49.00." },
    { "from": "agent", "text": "Thanks for telling us. I can see two payments and I am checking the second one now." },
    { "from": "customer", "text": "Great. The second one has the reference 7F3A-22C9 if that helps." }
  ],
  "payments": [
    { "reference": "7F3A-22B1", "amount": 49.0, "currency": "USD", "status": "settled" },
    { "reference": "7F3A-22C9", "amount": 49.0, "currency": "USD", "status": "pending" }
  ],
  "metrics": { "first_reply_seconds": 412, "reopened": false, "satisfaction": null },
  "tools": [
    {
      "name": "refund_payment",
      "description": "Refund one payment by its reference.",
      "input_schema": {
        "type": "object",
        "properties": { "reference": { "type": "string" }, "amount": { "type": "number", "minimum": 0 } },
        "required": ["reference"]
      }
    }
  ]
}
`;

export const TOKEN_SAMPLES: readonly TokenSample[] = [
  { id: 'prose', name: 'English prose', judges: 'charsPerToken', text: PROSE.trim() },
  { id: 'code', name: 'Source code', judges: null, text: CODE.trim() },
  { id: 'chinese', name: 'Chinese', judges: 'cjkCharsPerToken', text: CHINESE },
  { id: 'json', name: 'JSON', judges: null, text: JSON_MIXED.trim() },
];
