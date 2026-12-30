/**
 * The fixed texts scripts/check-claude-token-ratio.ts has counted.
 *
 * Do not edit them: the same text every month is what makes one month's count
 * comparable with the next. A test holds their fingerprint. All were written for
 * this file, so nothing here belongs to anybody else.
 *
 * The first four are the texts of the first measurement (2026-12-30). The rest
 * were added the same day so that no figure rests on one text: more kinds and
 * lengths of Chinese (Simplified and Traditional), and two more each of English
 * prose, source code and JSON.
 *
 * Template strings, not text files: JavaScript reads every line break in one as a
 * single character, so a Windows checkout sends exactly what Linux does.
 */
export interface TokenSample {
  id: string;
  name: string;
  /**
   * The group whose total is judged, each against the calculator's figure for it:
   * `prose` is plain English (`proseCharsPerToken`), `code` is source code and
   * JSON (`codeCharsPerToken`), `chinese` is text that is all Chinese
   * (`cjkCharsPerToken`), `japanese` all Japanese (`japaneseCharsPerToken`).
   * `korean` and `holdout` are shown and judge nothing. Null for a text that
   * belongs to no group (Chinese or Japanese with Latin terms in it). No single
   * text is judged: one average cannot fit every text of a kind.
   */
  pool: 'prose' | 'code' | 'chinese' | 'japanese' | 'korean' | 'holdout' | null;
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

/** Explaining and instructing: product notes, meeting minutes, a how-to. */
const PROSE_TECHNICAL = `
Version 4.2 changes how the application stores drafts. Until now a draft was saved only when you pressed the save button, which meant that closing the window by accident could lose an afternoon of work. Drafts are now written to disk every thirty seconds, and again whenever the window loses focus. The previous ten copies are kept, so you can go back to an earlier state from the History menu. If you work on a shared drive, turn on the option called "Lock while editing" to stop two people from overwriting each other.

Minutes of the operations meeting, second week of the quarter. Present: the heads of logistics, finance and customer support, and two regional managers by video. The warehouse move is on schedule, although the racking supplier has warned of a possible delay of up to nine working days. Finance reported that shipping costs rose by about six percent compared with the same period last year, mostly because of fuel surcharges. Support asked for two temporary staff during the move, since late deliveries always produce more calls. It was agreed to review the request once the supplier confirms a date. Next meeting in two weeks.

To calibrate the sensor, place it on a flat surface away from direct sunlight and leave it switched on for at least fifteen minutes. Open the settings panel, choose Calibration, and follow the three steps shown on the screen. The first step measures the background level, so nothing should move near the device while it runs. The second asks you to hold the reference card about twenty centimeters from the lens. The third saves the result and restarts the device. If the status light stays orange after the restart, repeat the procedure in a darker room, and check that the reference card is clean and not bent.

Most households underestimate how much they spend on small recurring payments. A streaming service here, a storage plan there, an app that renewed itself after a free trial: none of them is large, and that is exactly why they survive. A practical habit is to read through one full bank statement every three months and to ask of each line whether you would sign up for it again today. Whatever fails that test can usually be canceled in a few minutes, and the saving repeats every month without any further effort.
`;

/** People talking: short turns, questions, contractions. */
const PROSE_CONVERSATION = `
"Did you ever hear back from the landlord?"

"Finally, yes. He called this morning. He says the plumber can come on Friday, but only between eight and noon, so one of us has to be home."

"I can't do Friday. I've got that training thing all day, remember? Could your brother let him in?"

"Maybe. I'll ask him tonight. Honestly, I'm just glad somebody's coming. I'm tired of putting a bucket under the sink."

"Same. Oh, and while you've got him on the phone, mention the window in the hallway. It doesn't close all the way, and it's only going to get colder."

"Good point. Anything else? I'd rather give him one long list than call him five times."

"The light on the stairs. It's been flickering for weeks. I thought it was the bulb, so I changed it, and it still does it."

"Okay. Sink, window, stair light. I'm writing it down so I don't forget."

Hey! Are you still coming on Saturday? We're thinking of meeting at the lake around ten, before it gets crowded. Bring a jacket, it was freezing last time. Sam is bringing the grill and I've got drinks, so if you could pick up bread and something sweet that would be perfect. No pressure if you can't make it, just let me know by Thursday so I know how much food to buy. Also, do you still have my blue cooler? I can't find it anywhere and I'm starting to think I left it at your place in the summer.

So what did you think of the film? I liked the first half a lot, but I felt it lost its way after they left the city. My friend loved the ending. I didn't really get it, to be honest. Why would she go back, after everything that happened? Maybe I missed something. Anyway, the music was great, and I'd watch it again just for the scenes on the train. What about you? Would you recommend it, or should I tell my sister to wait until she can watch it at home?

I'm sorry, could you say that again? The line is really bad. You're breaking up. No, I can hear you now. Yes. Yes, that's right, the appointment is for the fourteenth. Oh, I see. Is there anything earlier in the week? Tuesday would be fine. Half past three? That works. Thank you so much, I really appreciate it. Have a nice day. Bye!
`;

const CODE_GO_SHELL = `
package inventory

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"sync"
)

type Item struct {
	ID       int    \`json:"id"\`
	Name     string \`json:"name"\`
	Quantity int    \`json:"quantity"\`
}

var ErrNotFound = errors.New("inventory: no such item")

type Store struct {
	mu    sync.RWMutex
	items map[int]Item
}

func NewStore() *Store {
	return &Store{items: make(map[int]Item)}
}

func (s *Store) Get(id int) (Item, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	item, ok := s.items[id]
	if !ok {
		return Item{}, ErrNotFound
	}
	return item, nil
}

func (s *Store) Adjust(id, delta int) (Item, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	item, ok := s.items[id]
	if !ok {
		return Item{}, ErrNotFound
	}
	if item.Quantity+delta < 0 {
		return Item{}, errors.New("inventory: quantity would go below zero")
	}
	item.Quantity += delta
	s.items[id] = item
	return item, nil
}

func (s *Store) HandleGet(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		http.Error(w, "id must be a number", http.StatusBadRequest)
		return
	}
	item, err := s.Get(id)
	if errors.Is(err, ErrNotFound) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(item)
}

#!/usr/bin/env bash
# ---- backup.sh ----
set -euo pipefail

SOURCE_DIR="\${1:?usage: backup.sh <source> <target>}"
TARGET_DIR="\${2:?usage: backup.sh <source> <target>}"
STAMP="$(date +%Y-%m-%d_%H%M)"
ARCHIVE="$TARGET_DIR/backup_$STAMP.tar.gz"

mkdir -p "$TARGET_DIR"
tar --exclude='*.tmp' --exclude='node_modules' -czf "$ARCHIVE" -C "$SOURCE_DIR" .
echo "wrote $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"

# Keep the fourteen newest archives.
ls -1t "$TARGET_DIR"/backup_*.tar.gz | tail -n +15 | while read -r old; do
  rm -- "$old"
  echo "removed $old"
done
`;

const CODE_WEB_JAVA = `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Opening hours</title>
    <link rel="stylesheet" href="/styles/main.css" />
  </head>
  <body>
    <header class="site-header">
      <a class="logo" href="/">Corner Bakery</a>
      <nav aria-label="Main">
        <ul>
          <li><a href="/menu">Menu</a></li>
          <li><a href="/hours" aria-current="page">Hours</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </nav>
    </header>
    <main>
      <h1>Opening hours</h1>
      <table class="hours">
        <tbody>
          <tr><th scope="row">Monday to Friday</th><td>7:00 to 18:00</td></tr>
          <tr><th scope="row">Saturday</th><td>8:00 to 14:00</td></tr>
          <tr><th scope="row">Sunday</th><td>Closed</td></tr>
        </tbody>
      </table>
      <button type="button" id="notify" disabled>Tell me when you open</button>
    </main>
    <script type="module" src="/scripts/hours.js"></script>
  </body>
</html>

/* ---- main.css ---- */
:root {
  --ink: #1d1b19;
  --paper: #fbf8f3;
  --accent: #b4532a;
  --gap: clamp(0.75rem, 2vw, 1.5rem);
}

body {
  margin: 0;
  color: var(--ink);
  background: var(--paper);
  font: 1rem/1.55 system-ui, sans-serif;
}

.site-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gap);
  border-bottom: 1px solid color-mix(in srgb, var(--ink) 15%, transparent);
}

.hours th {
  text-align: left;
  padding-right: 2rem;
  font-weight: 600;
}

@media (max-width: 40rem) {
  .site-header { flex-direction: column; gap: 0.5rem; }
  .hours th, .hours td { display: block; padding: 0.125rem 0; }
}

// ---- RateLimiter.java ----
package com.example.gateway;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public final class RateLimiter {
    private final int capacity;
    private final Duration window;
    private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

    public RateLimiter(int capacity, Duration window) {
        if (capacity <= 0) {
            throw new IllegalArgumentException("capacity must be positive");
        }
        this.capacity = capacity;
        this.window = window;
    }

    public boolean tryAcquire(String clientId) {
        Instant now = Instant.now();
        Bucket bucket = buckets.compute(clientId, (key, current) -> {
            if (current == null || current.start.plus(window).isBefore(now)) {
                return new Bucket(now, 1);
            }
            return new Bucket(current.start, current.count + 1);
        });
        return bucket.count <= capacity;
    }

    private record Bucket(Instant start, int count) {}
}
`;

/** One line with no spaces, as an API sends it: ids, numbers, dates, short strings. */
const JSON_COMPACT =
  '{"object":"list","has_more":true,"next_cursor":"b3JkXzAwMDAxOTg0","data":[' +
  '{"id":"ord_00001971","created":1767312000,"status":"shipped","currency":"EUR","total":128.4,"tax":20.5,"items":[{"sku":"KB-104-ISO","qty":1,"price":89.9},{"sku":"CBL-USBC-2M","qty":2,"price":9.0}],"shipping":{"method":"standard","carrier":"postal","tracking":"RR482915530DE","eta":"2026-01-08"},"customer":{"id":"cus_8841","country":"DE","returning":true}},' +
  '{"id":"ord_00001972","created":1767315642,"status":"processing","currency":"USD","total":54.0,"tax":0,"items":[{"sku":"MUG-CER-350","qty":4,"price":13.5}],"shipping":{"method":"express","carrier":"courier","tracking":null,"eta":"2026-01-04"},"customer":{"id":"cus_9120","country":"US","returning":false}},' +
  '{"id":"ord_00001973","created":1767319207,"status":"refunded","currency":"GBP","total":312.75,"tax":52.13,"items":[{"sku":"CHAIR-ERG-BLK","qty":1,"price":249.0},{"sku":"MAT-FLOOR-120","qty":1,"price":11.62}],"shipping":{"method":"freight","carrier":"pallet","tracking":"PX-00719-442","eta":null},"customer":{"id":"cus_7315","country":"GB","returning":true},"refund":{"amount":312.75,"reason":"damaged_in_transit","at":1767851002}},' +
  '{"id":"ord_00001974","created":1767320011,"status":"shipped","currency":"JPY","total":18400,"tax":1672,"items":[{"sku":"LAMP-DSK-WHT","qty":2,"price":6200},{"sku":"BULB-E26-9W","qty":6,"price":721.33}],"shipping":{"method":"standard","carrier":"postal","tracking":"EJ118300492JP","eta":"2026-01-09"},"customer":{"id":"cus_6008","country":"JP","returning":false}},' +
  '{"id":"ord_00001975","created":1767323890,"status":"canceled","currency":"USD","total":0,"tax":0,"items":[],"shipping":null,"customer":{"id":"cus_9120","country":"US","returning":true},"canceled_at":1767324102,"note":"duplicate of ord_00001972"}' +
  '],"summary":{"count":5,"shipped":2,"processing":1,"refunded":1,"canceled":1,"gross_by_currency":{"EUR":128.4,"USD":54.0,"GBP":312.75,"JPY":18400},"generated_at":"2026-01-02T03:58:10.221Z","request_id":"req_5f0c2e9a71d34b6f","took_ms":37}}';

/** Settings a person edits: indented, long sentences inside the values. */
const JSON_CONFIG = `
{
  "name": "newsletter-service",
  "version": "2.7.1",
  "private": true,
  "description": "Collects sign-ups, sends a weekly digest and removes addresses that bounce.",
  "schedule": {
    "digest": { "cron": "0 7 * * MON", "timezone": "America/Chicago", "enabled": true },
    "cleanup": { "cron": "30 2 1 * *", "timezone": "UTC", "enabled": true }
  },
  "mail": {
    "from_name": "The Garden Club",
    "reply_to": "hello@example.org",
    "subject_template": "This week in the garden: {{headline}}",
    "max_per_minute": 240,
    "retry": { "attempts": 4, "backoff_seconds": [30, 120, 600, 3600] }
  },
  "templates": {
    "welcome": {
      "subject": "Welcome, and thank you for joining",
      "body": "You are now on the list. Every Monday morning we send one short message with what to plant, what to prune and what to leave alone. You can leave at any time with the link at the bottom of each message."
    },
    "goodbye": {
      "subject": "You have been removed",
      "body": "We have taken your address off the list and will not write again. If this was a mistake, you can sign up again on the website in less than a minute."
    }
  },
  "features": { "double_opt_in": true, "track_opens": false, "track_clicks": false, "archive_public": true },
  "limits": { "subscribers": 25000, "message_kb": 180, "images_per_message": 6 },
  "locales": ["en-US", "es-MX", "fr-CA"],
  "maintainers": [
    { "role": "editor", "since": "2023-04-11", "can_publish": true },
    { "role": "reviewer", "since": "2024-09-02", "can_publish": false }
  ]
}
`;

/** News writing, Simplified. Chinese characters and Chinese punctuation only. */
const CHINESE_NEWS = [
  '本市交通部门昨天宣布，连接东西两岸的新跨江大桥将于下月初正式通车。这座大桥全长约三公里，双向六车道，历时四年建成，总投资超过二十亿元。通车以后，从老城区到新区的行车时间预计将从五十分钟缩短到十五分钟左右。',
  '负责人在发布会上表示，大桥在设计阶段充分考虑了防洪和抗风的要求，桥面还专门设置了人行道和自行车道，方便市民步行和骑车过江。为了减少对周边居民的影响，靠近住宅区的路段全部安装了隔音屏障。',
  '与此同时，公交公司将新开三条经过大桥的线路，早晚高峰每五分钟一班，并与地铁二号线实现换乘。部分市民担心通车初期会出现拥堵，交通部门回应说，已经制定了分流方案，并将在主要路口增派人员疏导。',
  '经济学者认为，这座大桥不仅会改善居民出行，也会带动沿线的商业和住房市场。不过也有专家提醒，新区的学校、医院等公共设施还需要同步建设，否则人口增加以后，服务的压力会明显上升。市政府表示，相关规划已经列入明年的重点工作。',
  '另据气象部门预报，本周后期将有一次明显的降温和降雨过程，最低气温可能下降八度左右。有关部门提醒市民及时添加衣物，驾车出行时注意路面湿滑，并关注最新发布的天气预警信息。学校和幼儿园是否停课，将由教育部门在前一天晚上八点以前另行通知。',
].join('');

/** Everyday talk, Simplified: short turns, particles, questions. */
const CHINESE_CONVERSATION = [
  '你到哪儿了？我已经在地铁站门口等了十分钟了。哎呀不好意思，我刚下公交车，马上就到，你再等我两分钟好吗？行吧，那你快点儿，电影七点半开始，咱们还得先去取票呢。知道啦知道啦，对了，你吃晚饭了没有？还没呢，下班就直接过来了，饿死我了。那看完电影咱们去吃火锅怎么样？我知道附近新开了一家，听说味道特别好，就是得排队。排队就排队呗，反正明天是周末，不用早起。',
  '哈哈，说得也是。哦对了，上次你借我的那本书我看完了，真的太好看了，结尾我都看哭了。是吧是吧，我就说你肯定会喜欢的！那个作者还写了另外一本，我回头找出来给你。太好了，谢谢你啊。跟我还客气什么。哎，我看见你了，你是不是穿着一件红色的外套？对对对，就是我，你在哪儿呢？你往左边看，我在便利店门口朝你挥手呢。看见了看见了，我这就过去！',
  '话说回来，你最近工作怎么样，还是天天加班吗？别提了，这个月就没有哪天是准时走的，老板说下个月会好一点儿，谁知道呢。唉，辛苦你了，今天就什么都别想，好好放松一下吧。嗯，听你的，走吧走吧，再不进去真的要迟到了。',
  '等一下，我的手机好像快没电了，你带充电宝了吗？带了带了，在我包里，一会儿坐下了给你。你可真是我的救星。少来，下次记得自己带。好好好，下次一定。',
].join('');

/** A longer passage, Simplified: an essay that narrates, describes and argues. */
const CHINESE_LONG = [
  '我的外公在山脚下有一个小小的菜园。说是菜园，其实不过是屋子后面的一块空地，用竹篱笆围了起来。小时候每年暑假我都要去那里住上一个月，那块地也就成了我对夏天最早的记忆。',
  '外公每天天不亮就起床，先烧一壶水，泡一杯很浓的茶，然后戴上草帽走进菜园。他做事很慢，从来不着急。浇水的时候，他用一个旧木瓢，一瓢一瓢地浇在每一棵菜的根部，而不是像邻居那样拿着水管到处乱喷。我问他为什么不用水管，那样不是快得多吗？他说，快有什么用，水要到根上才算数，浇在叶子上，太阳一晒就没了。',
  '那时候我听不懂这句话，只觉得外公固执。我更喜欢做的事情是抓虫子和摘西红柿。西红柿要挑那种红得发亮、摸上去有一点软的，直接在衣服上擦一擦就可以吃，又酸又甜，汁水会顺着手腕一直流到胳膊上。外婆看见了总要说我两句，外公却在旁边笑，说孩子嘛，吃得高兴最要紧。',
  '菜园的角落里有一棵柿子树，是外公年轻的时候种下的。夏天它只是一棵普通的树，叶子很密，可以在下面乘凉。外公在树下放了一张竹椅，中午太热的时候，他就坐在那里听收音机，听着听着就睡着了。我常常趁他睡着，偷偷把收音机的声音调小，再把他的草帽盖在他的脸上，挡住从树叶中间漏下来的阳光。',
  '后来我上了中学，功课越来越多，暑假也不再去乡下了。再后来我到很远的城市读大学、工作，一年只能回去一两次。每次回去，外公都要带我去看他的菜园，告诉我今年种了什么，哪一样长得好，哪一样被虫子吃了。他的背越来越弯，浇水的时候要歇好几次，但是那个旧木瓢他一直没有换。',
  '前年秋天，外公去世了。办完事情以后，我一个人走到屋后。菜园里的菜已经没有人管，长得乱七八糟，只有那棵柿子树上挂满了橙红色的果子，像一盏一盏的小灯笼。我在竹椅上坐了很久，忽然想起他说过的那句话，水要到根上才算数。',
  '这些年我在城市里学会了很多让事情变快的办法，快速地读书，快速地回复消息，快速地做决定。可是真正留下来的东西，好像都是慢慢得到的。一门手艺，一段友谊，对一个地方的感情，没有哪一样可以用水管去喷。它们都需要有人一瓢一瓢地，把水送到根上去。',
  '现在我在自己家的阳台上也种了几盆菜，有小葱，有辣椒，还有一棵总是不肯结果的西红柿。每天早上出门以前，我会用一个杯子给它们浇水，浇得很慢。邻居的孩子有一次趴在栏杆上问我，叔叔，你为什么不买一个喷壶呢？我想了想，把外公的那句话原样告诉了他。他显然没有听懂，眨了眨眼睛就跑开了。没有关系，我想，等他长大了，也许有一天会自己想起来的。',
].join('');

/** Traditional characters: a notice and a description, as written in Taiwan. */
const CHINESE_TRADITIONAL = [
  '颱風即將接近，氣象單位預估明天下午到晚上風雨最為明顯，請各位住戶提前做好準備。陽臺上的花盆、曬衣架和其他容易被風吹落的物品，請務必收進室內。地下停車場的防水閘門將在明天中午關閉，需要用車的住戶請在此之前把車輛移到地面。',
  '管理委員會已經檢查過大樓的排水系統和緊急發電機，目前運作正常。如果發生停電，電梯將暫停使用，請改走樓梯，並留意家中長輩和孩童的安全。建議每戶準備手電筒、飲用水以及兩到三天的乾糧。如有任何緊急狀況，請立即聯絡一樓的管理員，我們會盡快協助處理。',
  '這條老街的夜市每逢週末才開張，傍晚五點以後，攤販陸續把推車推到固定的位置，點亮招牌。最受歡迎的是街口那家賣蚵仔煎的，老闆娘做了三十多年，動作俐落，從不多話。再往裡面走，有現烤的玉米、冰涼的仙草，還有一攤專門替人修理雨傘和鑰匙的老師傅。',
  '許多遊客是為了美食而來，當地人卻更在意這裡的氣氛。鄰居們在攤位之間互相打招呼，孩子們拿著零用錢跑來跑去，老人家坐在廟前的長椅上聊天。有人說，夜市的存在讓這個社區保留了一點從前的樣子。近年來租金上漲，年輕人不太願意接手，幾個老攤位已經悄悄收了起來，不知道這樣的熱鬧還能持續多久。區公所最近開始補助願意學習傳統手藝的年輕人，希望能把這些味道留下來。',
].join('');

/**
 * Technical writing as it is really written: Chinese sentences with product
 * names, commands, numbers and spaces in Latin script. The calculator prices the
 * Chinese characters with one ratio and the rest with the other.
 */
const CHINESE_TECHNICAL = `
在 Kubernetes 集群中部署 Redis 7.2 时，建议把 maxmemory 设置为容器内存上限的 75% 左右，例如容器限制为 4GB，就设置为 3GB，并把淘汰策略 maxmemory-policy 设为 allkeys-lru。如果使用 Helm 安装，可以在 values.yaml 中修改 master.resources.limits.memory，然后执行 helm upgrade --install cache bitnami/redis -f values.yaml 使配置生效。

升级到 Node.js 22 以后，原来基于 CommonJS 的模块可能会出现 ERR_REQUIRE_ESM 错误。解决办法有两种：一是在 package.json 里加上 "type": "module"，并把 require() 改成 import；二是继续使用 CommonJS，但通过 await import() 动态加载只提供 ESM 的依赖。建议先运行 npm outdated 查看哪些包需要更新，再逐个处理。

本次接口的平均响应时间从 320ms 降到了 85ms，P99 从 1.8s 降到 410ms。主要的改动有三项：第一，给 orders 表的 customer_id 和 created_at 两列加了联合索引；第二，把原来的 N+1 查询合并成一条 JOIN 语句；第三，对商品详情增加了 60 秒的缓存。压测使用 k6，并发 200，持续 10 分钟，错误率低于 0.01%。

如果在 macOS 上遇到 Docker Desktop 占用 CPU 过高的问题，可以先打开 Settings，在 Resources 里把 CPUs 调到 4、Memory 调到 6GB，然后重启。还不行的话，执行 docker system prune -a 清理不用的镜像，通常可以释放 10GB 以上的磁盘空间。注意这个命令会删除所有没有被容器使用的镜像，执行前请确认。
`;

/** Japanese, for comparison: the calculator prices kana and kanji with the Chinese ratio. */
const JAPANESE = [
  '朝六時を少し過ぎたころ、フェリーは港を出た。桟橋の街灯はまだついていた。乗客のほとんどは毎日この船で通勤している人たちで、もう海を眺めることもない。本を読んだり、眠ったり、コーヒーの列に並んで、十月の終わりにしては暖かすぎる天気の話をしたりしていた。',
  'お問い合わせいただき、ありがとうございます。お届けした商品に破損があったとのこと、大変申し訳ございません。本日、新しい商品を速達でお送りいたしましたので、木曜日までには届く予定です。破損した商品をご返送いただく必要はございません。新しい商品に何か問題がございましたら、このメールにそのままご返信ください。',
  'パンづくりでいちばん大切なのは、待つことだ。小麦粉、水、塩、イーストを粉っぽさがなくなるまで混ぜ、ボウルにふたをして一時間そのままにしておく。生地は最初ざらざらしているが、やがてひとりでになめらかになる。何度か折りたたんでもう一度休ませ、空気を逃がさないようにやさしく形を整える。とても熱いオーブンで、思っているよりも濃い色になるまで焼き、完全に冷めてから切ること。',
  '委員会は古い図書館の建物について三つの案を検討した。一つ目は集合住宅に改装する案、二つ目は一階だけを市民に開放して残りを事務所として貸し出す案、三つ目は開館時間を延ばし蔵書を減らしたうえで図書館として復元する案である。どの案を選ぶにしても、冬が来る前に屋根を修理しなければならないという点で、委員の意見は一致した。',
].join('');

/** Mostly hiragana, as in a story for small children. */
const JAPANESE_KANA = [
  'むかしむかし、あるところに、ちいさなきつねがすんでいました。きつねは、まいあさ、おひさまがのぼるまえにおきて、もりのなかをさんぽするのがだいすきでした。あるひ、きつねは、かわのそばで、ないているうさぎをみつけました。どうしたの、ときつねがきくと、うさぎは、おうちへかえるみちがわからなくなってしまったの、といいました。',
  'きつねは、すこしかんがえてから、いいました。だいじょうぶ、ぼくがいっしょにさがしてあげるよ。ふたりは、てをつないで、もりのおくへあるいていきました。とちゅうで、おおきなくまにあいました。くまは、こわいかおをしていましたが、ほんとうはとてもやさしくて、うさぎのおうちなら、あのおおきなきのむこうだよ、とおしえてくれました。',
  'ふたりがきのむこうへいってみると、ちいさなあかいやねのおうちがありました。うさぎのおかあさんが、まどからかおをだして、うれしそうにてをふっています。うさぎは、ありがとう、きつねさん、といって、おうちのなかへはしっていきました。',
  'そのよる、きつねは、じぶんのあなにもどって、ほしをみながらおもいました。だれかをたすけると、じぶんのこころもあたたかくなるんだなあ。それから、きつねとうさぎは、いちばんのなかよしになって、まいにちいっしょにあそびましたとさ。おしまい。',
].join('');

/** Mostly kanji, as in official announcements and economic news. */
const JAPANESE_KANJI = [
  '政府は本日、来年度予算案を閣議決定した。一般会計総額は過去最大規模となり、社会保障関係費と防衛関係費の増加が主因である。財務省は、税収増を見込む一方、新規国債発行額を前年度比で減額する方針を示した。',
  '日本銀行は金融政策決定会合において、政策金利の据え置きを全員一致で決定した。総裁は記者会見で、物価上昇率は目標水準付近で推移しているとの認識を示し、今後の経済指標を慎重に見極める必要性を強調した。市場関係者の間では、追加利上げの時期を巡り見方が分かれている。',
  '厚生労働省の調査結果によると、有効求人倍率は前月比で微増し、完全失業率は横ばいとなった。製造業及び建設業における人手不足は依然として深刻であり、企業各社は賃金引上げや労働環境改善等の対策を講じている。',
  '国土交通省は、高速道路の老朽化対策として、橋梁及び隧道の大規模改修計画を公表した。総事業費は約三兆円、事業期間は十五年間を想定している。地方自治体からは、財政負担の軽減を求める要望書が提出された。',
  '文部科学省は、大学入学共通試験の実施要項を発表した。出願期間、試験日程、受験料等は例年通りであるが、情報科目の配点比率が一部変更される。受験生及び保護者は、各大学の募集要項を必ず確認されたい。',
].join('');

/** Many katakana loanwords, as in advertising and everyday office talk. */
const JAPANESE_KATAKANA = [
  '新しいスマートフォンアプリをダウンロードして、アカウントを作るだけで、すぐにオンラインショッピングを楽しめます。キャンペーン期間中は、クーポンコードを入力すると、すべてのアイテムがセール価格になります。',
  'このレストランのランチメニューは、サラダ、スープ、メインディッシュ、デザート、ドリンクのセットです。メインはハンバーグ、グリルチキン、シーフードパスタ、ベジタブルカレーからお選びいただけます。テイクアウトやデリバリーにも対応しています。',
  '週末はスポーツジムでトレーニングをしています。まずランニングマシンでウォーミングアップをして、それからストレッチとウエイトトレーニング、最後にプールでスイミングです。インストラクターのアドバイスのおかげで、フォームがかなりよくなりました。',
  'オフィスのリニューアルにあたり、ミーティングルームにはプロジェクターとホワイトボード、リフレッシュスペースにはコーヒーマシンとソファを設置しました。フリーアドレスなので、ノートパソコンとヘッドホンさえあれば、どのデスクでも仕事ができます。',
  'ホテルのチェックインはフロントでパスポートをご提示ください。ルームキーはカードタイプで、エレベーターとフィットネスセンターでもご利用になれます。ビュッフェスタイルのモーニングは、ロビーフロアのカフェテリアにて。',
].join('');

/** Japanese technical writing, with names, commands, numbers and spaces in Latin script. */
const JAPANESE_TECHNICAL = `
Next.js 15 にアップグレードすると、fetch のキャッシュがデフォルトで無効になります。以前と同じ動作にしたい場合は、fetch(url, { cache: 'force-cache' }) を指定するか、next.config.js の experimental.staleTimes で調整してください。App Router を使っているプロジェクトでは、まず npx @next/codemod@canary upgrade latest を実行するのが安全です。

PostgreSQL 16 で遅いクエリを調べるには、EXPLAIN (ANALYZE, BUFFERS) を付けて実行し、Seq Scan になっているテーブルを確認します。今回は users テーブルの email 列に B-tree インデックスを追加したところ、実行時間が 1,240ms から 18ms に短縮されました。shared_buffers は 2GB、work_mem は 64MB に設定しています。

GitHub Actions のワークフローが 10 分以上かかる場合は、actions/cache で node_modules をキャッシュし、テストを matrix で 4 並列に分割すると効果的です。Docker イメージのビルドには buildx と --cache-from を使い、main ブランチへの push のときだけデプロイするように if: github.ref == 'refs/heads/main' を追加してください。
`;

/** Korean. The calculator prices Hangul with the ordinary-text ratio, not the Chinese one. */
const KOREAN_GENERAL = `
아침 여섯 시가 조금 지나자 배는 항구를 떠났다. 부두의 가로등은 아직 켜져 있었다. 승객들은 대부분 매일 이 배로 출퇴근하는 사람들이라 더 이상 바다를 쳐다보지도 않았다. 책을 읽거나, 잠을 자거나, 커피를 사려고 줄을 서서 시월 말치고는 너무 따뜻한 날씨에 대해 이야기했다.

문의해 주셔서 감사합니다. 받으신 상품이 파손되어 있었다니 정말 죄송합니다. 오늘 새 상품을 빠른 배송으로 보내 드렸으며, 목요일까지는 도착할 예정입니다. 파손된 상품은 돌려보내지 않으셔도 됩니다. 새 상품에 문제가 있으면 이 메일에 바로 답장해 주세요. 제가 직접 처리하겠습니다.

빵을 만들 때 가장 중요한 것은 기다리는 일이다. 밀가루와 물, 소금, 이스트를 가루가 보이지 않을 때까지 섞은 다음 그릇을 덮고 한 시간 동안 그대로 둔다. 반죽은 처음에는 거칠어 보이지만 시간이 지나면 저절로 매끄러워진다. 몇 번 접어 준 뒤 다시 쉬게 하고, 공기가 빠지지 않도록 살살 모양을 잡는다. 아주 뜨거운 오븐에서 생각보다 진한 색이 날 때까지 굽고, 완전히 식은 다음에 자른다.
`;

const KOREAN_NEWS = `
시 교통국은 어제 강 동쪽과 서쪽을 잇는 새 다리가 다음 달 초에 정식으로 개통된다고 발표했다. 이 다리는 길이가 약 삼 킬로미터이고 왕복 여섯 차로이며, 사 년에 걸쳐 건설되었다. 개통 이후에는 구도심에서 신도시까지 걸리는 시간이 오십 분에서 십오 분 정도로 줄어들 전망이다.

관계자는 기자 회견에서 다리를 설계할 때 홍수와 강풍에 대비했으며, 시민들이 걷거나 자전거를 타고 강을 건널 수 있도록 보행로와 자전거 도로도 따로 만들었다고 밝혔다. 주택가와 가까운 구간에는 소음을 줄이기 위한 방음벽을 모두 설치했다.

한편 버스 회사는 다리를 지나는 노선 세 개를 새로 만들고, 출퇴근 시간에는 오 분마다 한 대씩 운행하기로 했다. 일부 시민들은 개통 초기에 길이 막힐 것을 걱정하고 있다. 이에 대해 교통국은 차량을 분산시키는 계획을 이미 세웠으며 주요 교차로에 안내 인력을 더 배치하겠다고 답했다.

전문가들은 이 다리가 주민들의 이동을 편리하게 할 뿐 아니라 주변 상권과 주택 시장에도 도움이 될 것이라고 보고 있다. 다만 신도시의 학교와 병원 같은 공공시설도 함께 늘려야 한다는 지적이 나온다.
`;

/*
 * Hold-out texts, added 2026-12-30 after the rule that tells plain English from
 * code was written, to test it on texts it was not tuned on. They belong to no
 * total and judge nothing; the table shows how far off each one is.
 */

/** An opinion piece: long sentences, few symbols. */
const HOLDOUT_ESSAY = `
There is a particular kind of tiredness that comes from being reachable all the time. It is not the tiredness of hard work, which at least ends when the work does. It is closer to the feeling of standing in a doorway, neither in the room nor out of it, waiting for someone who may or may not arrive. For most of history, being away meant being unreachable, and nobody thought that was rude. A letter took a week. A telephone rang in an empty house. People assumed you would answer when you could, and they were usually right.

What changed was not only the technology but the expectation that came with it. Once a message can be read within seconds, a reply that takes a day begins to look like a decision. We read silence as a statement, and so we answer quickly to avoid being misunderstood, and everyone else does the same, and the pace rises for all of us without anyone having chosen it.

I do not think the answer is to throw the phone in a lake, although I understand the appeal. The more useful habit, I have found, is to decide in advance when I will look, and to tell the people who matter what that rhythm is. Twice a day is enough for almost everything. The few things that cannot wait have a way of finding you anyway. What surprised me most, when I tried it, was not how much calmer the days became but how little anyone else noticed. The urgency, it turns out, had been mostly mine.
`;

/** A work email with a short list, as people really write them. */
const HOLDOUT_EMAIL = `
Subject: Notes from Tuesday and next steps for the spring catalog

Hi everyone,

Thanks for making time on Tuesday. Here is what I took away from the conversation, so please correct me if I got anything wrong.

- The photo shoot moves to the week of March 9. Dana will confirm the studio by Friday.
- We are cutting the catalog from 48 pages to 40. The outdoor furniture section loses four pages, and lighting and textiles lose two each.
- Prices will be printed this time. Finance needs the final list no later than February 20 so that there is time to check it twice.
- The cover is still open. We liked both options, and Priya will bring a third on Monday.

Two things are still worrying me. First, the printer has not confirmed the paper we asked for, and the alternative is noticeably thinner. Second, nobody owns the translation yet. Last year we started it three weeks too late and paid for a rush job, and I would rather not repeat that.

Could each of you reply by Thursday with anything that is missing from this list? If I hear nothing, I will assume we agree and send the schedule to the agency on Friday morning.

Thanks again, and see you on Monday at ten.

Best,
Morgan
`;

const HOLDOUT_RUST = `
use std::collections::HashMap;
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub enum Token {
    Number(f64),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    LParen,
    RParen,
}

#[derive(Debug)]
pub struct LexError {
    pub position: usize,
    pub found: char,
}

impl fmt::Display for LexError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "unexpected '{}' at position {}", self.found, self.position)
    }
}

pub fn lex(input: &str) -> Result<Vec<Token>, LexError> {
    let chars: Vec<char> = input.chars().collect();
    let mut tokens = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            ' ' | '\\t' | '\\n' => i += 1,
            '+' => { tokens.push(Token::Plus); i += 1; }
            '-' => { tokens.push(Token::Minus); i += 1; }
            '*' => { tokens.push(Token::Star); i += 1; }
            '/' => { tokens.push(Token::Slash); i += 1; }
            '(' => { tokens.push(Token::LParen); i += 1; }
            ')' => { tokens.push(Token::RParen); i += 1; }
            _ if c.is_ascii_digit() => {
                let start = i;
                while i < chars.len() && (chars[i].is_ascii_digit() || chars[i] == '.') {
                    i += 1;
                }
                let text: String = chars[start..i].iter().collect();
                tokens.push(Token::Number(text.parse().unwrap_or(0.0)));
            }
            _ if c.is_alphabetic() => {
                let start = i;
                while i < chars.len() && chars[i].is_alphanumeric() {
                    i += 1;
                }
                tokens.push(Token::Ident(chars[start..i].iter().collect()));
            }
            _ => return Err(LexError { position: i, found: c }),
        }
    }
    Ok(tokens)
}

pub fn count_idents(tokens: &[Token]) -> HashMap<String, usize> {
    let mut seen = HashMap::new();
    for token in tokens {
        if let Token::Ident(name) = token {
            *seen.entry(name.clone()).or_insert(0) += 1;
        }
    }
    seen
}
`;

const HOLDOUT_CSHARP = `
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace Library.Loans
{
    public record Loan(Guid BookId, Guid MemberId, DateOnly DueDate, bool Returned);

    public interface ILoanRepository
    {
        Task<IReadOnlyList<Loan>> ForMemberAsync(Guid memberId);
        Task SaveAsync(Loan loan);
    }

    /// <summary>Decides whether a member may borrow another book.</summary>
    public class LoanService
    {
        private const int MaxOpenLoans = 5;
        private readonly ILoanRepository _loans;
        private readonly Func<DateOnly> _today;

        public LoanService(ILoanRepository loans, Func<DateOnly>? today = null)
        {
            _loans = loans ?? throw new ArgumentNullException(nameof(loans));
            _today = today ?? (() => DateOnly.FromDateTime(DateTime.UtcNow));
        }

        public async Task<Loan> BorrowAsync(Guid memberId, Guid bookId, int days = 21)
        {
            var open = (await _loans.ForMemberAsync(memberId)).Where(l => !l.Returned).ToList();

            if (open.Count >= MaxOpenLoans)
            {
                throw new InvalidOperationException($"A member may hold at most {MaxOpenLoans} books.");
            }

            // Anything overdue blocks a new loan until it comes back.
            if (open.Any(l => l.DueDate < _today()))
            {
                throw new InvalidOperationException("Return the overdue books first.");
            }

            var loan = new Loan(bookId, memberId, _today().AddDays(days), Returned: false);
            await _loans.SaveAsync(loan);
            return loan;
        }
    }
}
`;

/** A weather answer: numbers, short keys, nested arrays. */
const HOLDOUT_JSON = `
{
  "location": { "name": "Lakeside", "lat": 46.812, "lon": -92.094, "elevation_m": 214, "timezone": "America/Chicago" },
  "generated": "2026-05-18T11:00:00-05:00",
  "units": { "temperature": "C", "wind": "km/h", "precipitation": "mm", "pressure": "hPa" },
  "current": {
    "temperature": 14.2,
    "feels_like": 12.9,
    "humidity": 71,
    "wind": { "speed": 18, "gust": 31, "direction": "NW" },
    "pressure": 1012.4,
    "condition": "partly_cloudy",
    "uv_index": 4
  },
  "hourly": [
    { "time": "12:00", "temperature": 15.0, "precipitation": 0.0, "probability": 5, "condition": "partly_cloudy" },
    { "time": "13:00", "temperature": 15.8, "precipitation": 0.0, "probability": 10, "condition": "cloudy" },
    { "time": "14:00", "temperature": 16.1, "precipitation": 0.2, "probability": 35, "condition": "light_rain" },
    { "time": "15:00", "temperature": 15.4, "precipitation": 1.1, "probability": 60, "condition": "rain" },
    { "time": "16:00", "temperature": 14.6, "precipitation": 0.7, "probability": 55, "condition": "rain" },
    { "time": "17:00", "temperature": 14.0, "precipitation": 0.0, "probability": 20, "condition": "cloudy" }
  ],
  "daily": [
    { "date": "2026-05-18", "high": 16.1, "low": 8.3, "sunrise": "05:31", "sunset": "20:42", "summary": "Showers in the afternoon, clearing by evening." },
    { "date": "2026-05-19", "high": 19.4, "low": 9.0, "sunrise": "05:30", "sunset": "20:43", "summary": "Mostly sunny with a light breeze from the west." },
    { "date": "2026-05-20", "high": 21.7, "low": 11.2, "sunrise": "05:29", "sunset": "20:44", "summary": "Warm and dry. Clouds increase late in the day." }
  ],
  "alerts": []
}
`;

/** A realistic request to a coding assistant: instructions, then a block of code. */
const HOLDOUT_PROMPT_CODE = `
I have a React component that shows a list of orders, and it has become very slow now that some customers have more than two thousand of them. Typing in the search box freezes the page for about a second on every key press. Please find out why and suggest a fix that does not require a new library. Keep the behavior the same: the filter should match the customer name or the order number, and it should not care about upper or lower case.

Here is the component:

\`\`\`jsx
import { useState } from 'react';

export function OrderList({ orders }) {
  const [query, setQuery] = useState('');

  const visible = orders
    .filter((order) => {
      const text = (order.customer + ' ' + order.number).toLowerCase();
      return text.includes(query.toLowerCase());
    })
    .sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt));

  return (
    <div className="orders">
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search orders" />
      <ul>
        {visible.map((order) => (
          <li key={order.number}>
            <strong>{order.customer}</strong> <span>#{order.number}</span>
            <time>{new Date(order.placedAt).toLocaleDateString()}</time>
          </li>
        ))}
      </ul>
    </div>
  );
}
\`\`\`

Please explain the cause in two or three sentences before you show any code, and then give me the whole corrected component rather than only the lines that changed. If there is more than one reasonable fix, show the simplest one and mention the other in a single sentence at the end.
`;

/** Instructions with an example of the JSON the answer must follow. */
const HOLDOUT_PROMPT_JSON = `
You will be given the text of a customer review. Read it carefully and return a single JSON object that describes it. Do not add any explanation before or after the object, and do not wrap it in a code block.

Use exactly these fields. The sentiment must be one of "positive", "neutral" or "negative". The rating is your best guess at the number of stars the customer would give, from 1 to 5. List at most three topics, in the customer's own words where possible. Set needs_reply to true only when the customer asks a question or reports a problem that someone should answer.

Here is an example of the format:

{
  "sentiment": "negative",
  "rating": 2,
  "topics": ["late delivery", "damaged box", "helpful phone support"],
  "needs_reply": true,
  "summary": "The order arrived five days late in a crushed box, although the agent on the phone was kind.",
  "language": "en"
}

If the review is not written in English, translate the summary into English but keep the topics in the original language, and set the language field to the two-letter code. If the text is empty or is clearly not a review, return {"error": "not_a_review"} and nothing else.

The review follows.

I ordered the large blue backpack for my daughter before the school year started. It came quickly and the color is exactly like the pictures. After three weeks one of the zippers stopped closing, which is disappointing at this price. Is there a warranty, and how do I use it?
`;

/** Documentation prose with commands, file names and a link inside the sentences. */
const HOLDOUT_DOCS = `
Getting started

Before you install anything, check that you have Python 3.11 or newer by running python --version in a terminal. Older versions will appear to work and then fail later with an error about match statements, which is confusing if you have not seen it before.

Create a virtual environment so that the project's packages do not mix with the ones your system uses. On macOS and Linux that is python -m venv .venv followed by source .venv/bin/activate; on Windows the second command is .venv\\Scripts\\activate instead. Then install the requirements with pip install -r requirements.txt, which takes a minute or two the first time.

The settings live in a file called config.toml in the project folder. Copy config.example.toml to that name and open it in any editor. Only two values have to be changed: data_dir, which is where downloaded files are kept, and max_workers, which should be no higher than the number of processor cores you have. Everything else has a sensible default, and each line has a comment explaining what it does.

To check that it all works, run python -m harvest --dry-run. A dry run reads the configuration, connects to each source and prints what it would download without saving anything. If you see a table with one row per source and no red lines, you are ready. If a row says TIMEOUT, the source is probably slow rather than broken; raise timeout_seconds from 30 to 60 and try again.

More detail on every option is in docs/configuration.md, and the answers to common problems are collected at https://example.org/harvest/faq, which is updated more often than this page.
`;

export const TOKEN_SAMPLES: readonly TokenSample[] = [
  { id: 'prose', name: 'English prose', pool: 'prose', text: PROSE.trim() },
  { id: 'code', name: 'Source code', pool: 'code', text: CODE.trim() },
  { id: 'chinese', name: 'Chinese', pool: 'chinese', text: CHINESE },
  { id: 'json', name: 'JSON', pool: 'code', text: JSON_MIXED.trim() },
  {
    id: 'prose-technical',
    name: 'English prose, explaining',
    pool: 'prose',
    text: PROSE_TECHNICAL.trim(),
  },
  {
    id: 'prose-conversation',
    name: 'English prose, conversation',
    pool: 'prose',
    text: PROSE_CONVERSATION.trim(),
  },
  {
    id: 'code-go-shell',
    name: 'Source code, Go and shell',
    pool: 'code',
    text: CODE_GO_SHELL.trim(),
  },
  {
    id: 'code-web-java',
    name: 'Source code, HTML, CSS and Java',
    pool: 'code',
    text: CODE_WEB_JAVA.trim(),
  },
  { id: 'json-compact', name: 'JSON, one line', pool: 'code', text: JSON_COMPACT },
  { id: 'json-config', name: 'JSON, settings', pool: 'code', text: JSON_CONFIG.trim() },
  { id: 'chinese-news', name: 'Chinese, news', pool: 'chinese', text: CHINESE_NEWS },
  {
    id: 'chinese-conversation',
    name: 'Chinese, conversation',
    pool: 'chinese',
    text: CHINESE_CONVERSATION,
  },
  { id: 'chinese-long', name: 'Chinese, long essay', pool: 'chinese', text: CHINESE_LONG },
  {
    id: 'chinese-traditional',
    name: 'Chinese, Traditional',
    pool: 'chinese',
    text: CHINESE_TRADITIONAL,
  },
  {
    id: 'chinese-technical',
    name: 'Chinese with Latin terms',
    pool: null,
    text: CHINESE_TECHNICAL.trim(),
  },
  { id: 'japanese', name: 'Japanese', pool: 'japanese', text: JAPANESE },
  { id: 'japanese-kana', name: 'Japanese, mostly hiragana', pool: 'japanese', text: JAPANESE_KANA },
  { id: 'japanese-kanji', name: 'Japanese, mostly kanji', pool: 'japanese', text: JAPANESE_KANJI },
  { id: 'japanese-katakana', name: 'Japanese, many loanwords', pool: 'japanese', text: JAPANESE_KATAKANA },
  {
    id: 'japanese-technical',
    name: 'Japanese with Latin terms',
    pool: null,
    text: JAPANESE_TECHNICAL.trim(),
  },
  { id: 'korean', name: 'Korean', pool: 'korean', text: KOREAN_GENERAL.trim() },
  { id: 'korean-news', name: 'Korean, news', pool: 'korean', text: KOREAN_NEWS.trim() },
  { id: 'holdout-essay', name: 'Hold-out: opinion essay', pool: 'holdout', text: HOLDOUT_ESSAY.trim() },
  { id: 'holdout-email', name: 'Hold-out: work email', pool: 'holdout', text: HOLDOUT_EMAIL.trim() },
  { id: 'holdout-rust', name: 'Hold-out: Rust', pool: 'holdout', text: HOLDOUT_RUST.trim() },
  { id: 'holdout-csharp', name: 'Hold-out: C#', pool: 'holdout', text: HOLDOUT_CSHARP.trim() },
  { id: 'holdout-json', name: 'Hold-out: JSON', pool: 'holdout', text: HOLDOUT_JSON.trim() },
  {
    id: 'holdout-prompt-code',
    name: 'Hold-out: prompt with a code block',
    pool: 'holdout',
    text: HOLDOUT_PROMPT_CODE.trim(),
  },
  {
    id: 'holdout-prompt-json',
    name: 'Hold-out: prompt with a JSON example',
    pool: 'holdout',
    text: HOLDOUT_PROMPT_JSON.trim(),
  },
  { id: 'holdout-docs', name: 'Hold-out: how-to with commands', pool: 'holdout', text: HOLDOUT_DOCS.trim() },
];
