/**
 * The calculator other sites can show in a frame, as one finished document.
 *
 * It is the only thing of ours that may be framed, so it is built to be worth
 * nothing to a page that frames it to trick somebody: no sign-up, no address
 * box, nothing saved, and one link, which opens promptspend.com in a new tab.
 *
 * The prices are written into the document. The script makes no request, so
 * the policy (`embedPolicy`) allows none. The starting numbers in the address
 * are read in the reader's browser and never by our server: the document is the
 * same bytes whatever the address says, and nothing typed can come back as HTML.
 *
 * Served by the public API Worker (`api/src/index.ts`) at one address on
 * promptspend.dev, because the website's own host tells browsers to refuse to
 * frame anything on it, and that stays.
 */
import { PRIVATE_BOX_HTML } from '../analytics/private-box';
import { effectivePricing } from '../engine/cost';
import { formatDay } from '../engine/format';
import { withScheduled } from '../pricing/options';
import type { Model, PricingCatalog } from '../pricing/types';

export const EMBED_CALCULATOR_PATH = '/embed/calculator';

/** What the frame may do, both in our header and in the snippet we publish. */
export const EMBED_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const EMBED_CSS = `:root{color-scheme:light dark;--bg:#fff;--ink:#101828;--soft:#4d5870;--line:#d0d7e5;--field:#f6f8fc;--accent:#1d4ed8}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#10151f;--ink:#eef1f8;--soft:#aab4c8;--line:#3a4560;--field:#19202e;--accent:#9db8ff}}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark;--bg:#10151f;--ink:#eef1f8;--soft:#aab4c8;--line:#3a4560;--field:#19202e;--accent:#9db8ff}
*{box-sizing:border-box}
body{margin:0;padding:16px;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
h1{margin:0 0 12px;font-size:18px;line-height:1.3}
.row{display:grid;gap:12px;align-items:end;grid-template-columns:repeat(auto-fit,minmax(128px,1fr))}
.row:first-child{margin-bottom:12px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
label{display:block;min-width:0;font-size:13px;font-weight:600}
input,select{display:block;width:100%;min-width:0;height:44px;margin-top:4px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink);font:inherit;font-size:16px;font-weight:400}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
ul{list-style:none;margin:16px 0 0;padding:0;border-top:1px solid var(--line)}
li{padding:12px 0;border-bottom:1px solid var(--line)}
.bill{display:flex;flex-wrap:wrap;gap:2px 12px;justify-content:space-between;align-items:baseline}
.bill b{font-size:20px;font-variant-numeric:tabular-nums}
.sum:empty{display:none}
.sum{margin:2px 0 0;color:var(--soft);font-size:13px;overflow-wrap:anywhere}
.from{margin:12px 0 0;font-size:13px;color:var(--soft)}
a{display:inline-block;padding:10px 0;margin:-10px 0;color:var(--accent)}`;

/**
 * The page's one script. Plain text here because its hash is what the policy
 * allows. `money` and `price` print as the site's own `formatMoney` and
 * `formatListPrice` do; the test holds them to it.
 */
export const EMBED_SCRIPT = `(function(){
'use strict';
var d=document,asked=new URLSearchParams(location.search);
var data=JSON.parse(d.getElementById('prices').textContent);
var el=function(id){return d.getElementById(id)};
var LIMITS={input:200000,output:200000,requests:100000000};
var UNITS={input:'input tokens',output:'output tokens',requests:'requests a day'};
var theme=asked.get('theme');
if(theme==='light'||theme==='dark')d.documentElement.setAttribute('data-theme',theme);
function whole(value,max){var n=Math.round(Number(value));return n>0?Math.min(n,max):0}
function money(v){
if(v>=100)return '$'+Math.round(v).toLocaleString('en-US');
if(v>=1)return '$'+v.toFixed(2);
if(v>=0.01)return '$'+v.toFixed(3);
if(v===0)return '$0';
return '$'+v.toFixed(Math.min(20,1-Math.floor(Math.log10(v))))}
function price(v){var t=v.toFixed(12).replace(/0+$/,''),n=t.length-t.indexOf('.')-1;
return '$'+(n===0?t.slice(0,-1):v.toFixed(Math.max(2,n)))}
function count(n){return n.toLocaleString('en-US')}
function find(id){for(var i=0;i<data.models.length;i++)if(data.models[i].id===id)return data.models[i];return null}
['model','compare'].forEach(function(name){var id=asked.get(name);if(id&&find(id))el(name).value=id});
['input','output','requests'].forEach(function(name){
if(asked.get(name)!==null)el(name).value=String(whole(asked.get(name),LIMITS[name]))});
function draw(){
var n={};
var noted=[];
['input','output','requests'].forEach(function(name){var typed=el(name).value;n[name]=whole(typed,LIMITS[name]);
if(typed!==''&&Number(typed)!==n[name])noted.push(count(n[name])+' '+UNITS[name])});
el('note').textContent=noted.length?'Counted as '+noted.join(', ')+'.':'';
var chosen=[find(el('model').value)],other=find(el('compare').value);
if(other&&other!==chosen[0])chosen.push(other);
el('bills').replaceChildren.apply(el('bills'),chosen.map(function(m){
var long=m.long&&n.input>=m.long.from,i=long?m.long.input:m.input,o=long?m.long.output:m.output;
var total=(n.input*i+n.output*o)/1e6*n.requests*30;
var li=d.createElement('li'),bill=d.createElement('div'),name=d.createElement('span'),sum=d.createElement('p'),b=d.createElement('b');
bill.className='bill';sum.className='sum';
name.textContent=m.name;b.textContent=money(total)+' a month';
sum.textContent='('+count(n.input)+' × '+price(i)+' + '+count(n.output)+' × '+price(o)+') ÷ 1,000,000 × '+count(n.requests)+' a day × 30 days.'
+(long?' Long-prompt price.':'')+(m.until?' Promotional price until '+m.until+'.':'');
bill.append(name,b);li.append(bill,sum);return li}));
el('full').href=data.site+'/?m='+chosen.map(function(m){return encodeURIComponent(m.id)}).join(',')
+'&sys=0&usr='+n.input+'&out='+n.output+'&t=1&cpd='+n.requests+'&utm_source=embed&utm_medium=calculator'}
el('fields').addEventListener('input',draw);
el('fields').hidden=false;
draw();
})();`;

interface Row {
  id: string;
  name: string;
  input: number;
  output: number;
  /** The higher price, and the first prompt size that pays it. */
  long?: { from: number; input: number; output: number };
  until?: string;
}

const inForce = (model: Model, asOf: Date): Row => {
  const listed = withScheduled(model.pricing, asOf);
  const pricing = effectivePricing(listed, asOf);
  const long = pricing.longContext;
  return {
    id: model.id,
    name: model.displayName,
    input: pricing.input,
    output: pricing.output,
    ...(long
      ? {
          long: {
            from: long.thresholdTokens + (long.thresholdInclusive ? 0 : 1),
            input: long.input,
            output: long.output,
          },
        }
      : {}),
    ...(pricing !== listed && listed.intro ? { until: formatDay(listed.intro.until) } : {}),
  };
};

/** The models it offers: sold today, at a price we have confirmed. */
export const inCalculator = (model: Model): boolean =>
  model.status === 'current' &&
  model.aliasOf === undefined &&
  model.provenance.stale !== true &&
  model.pricing.input > 0;

/** JSON that cannot close the element it sits in. */
const inScript = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

export function embedCalculatorHtml(catalog: PricingCatalog, asOf: Date, siteOrigin: string): string {
  const models = catalog.models.filter(inCalculator);
  if (models.length === 0) throw new Error('embed: no model to price');
  const groups = catalog.providers
    .map((provider) => ({
      name: provider.name,
      models: models
        .filter((model) => model.providerId === provider.id)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    }))
    .filter((group) => group.models.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const first = [...models].sort(
    (a, b) => (b.capabilityIndex ?? 0) - (a.capabilityIndex ?? 0) || a.id.localeCompare(b.id),
  )[0];
  const options = (chosen?: string): string =>
    groups
      .map(
        (group) =>
          `<optgroup label="${escapeHtml(group.name)}">${group.models
            .map(
              (model) =>
                `<option value="${escapeHtml(model.id)}"${model.id === chosen ? ' selected' : ''}>${escapeHtml(model.displayName)}</option>`,
            )
            .join('')}</optgroup>`,
      )
      .join('');
  const checked = formatDay(catalog.generatedAt.slice(0, 10));
  const data = { site: siteOrigin, models: models.map((model) => inForce(model, asOf)) };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>AI model cost calculator by PromptSpend</title>
<style>${EMBED_CSS}</style>
</head>
<body>
<main>
<h1>What will this AI model cost a month?</h1>
<div id="fields" hidden>
<div class="row">
<label>Model<select id="model">${options(first?.id)}</select></label>
<label>Compare with<select id="compare"><option value="">Nothing</option>${options()}</select></label>
</div>
<div class="row">
<label>Input tokens a request<input ${PRIVATE_BOX_HTML} id="input" type="number" inputmode="numeric" min="0" max="200000" step="100" value="1000"></label>
<label>Output tokens a request<input ${PRIVATE_BOX_HTML} id="output" type="number" inputmode="numeric" min="0" max="200000" step="100" value="500"></label>
<label>Requests a day<input ${PRIVATE_BOX_HTML} id="requests" type="number" inputmode="numeric" min="0" max="100000000" step="100" value="1000"></label>
</div>
<p id="note" class="sum" aria-live="polite"></p>
</div>
<ul id="bills" aria-live="polite"></ul>
<noscript><p>The calculator needs JavaScript.</p></noscript>
<p class="from"><a id="full" href="${escapeHtml(siteOrigin)}/" target="_blank" rel="noopener">Prices from PromptSpend, checked ${escapeHtml(checked)}</a></p>
</main>
<script type="application/json" id="prices">${inScript(data)}</script>
<script>${EMBED_SCRIPT}</script>
</body>
</html>
`;
}

/** Shown in the frame when the price list cannot be read: the link, and no figure. */
export const embedUnavailableHtml = (siteOrigin: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>AI model cost calculator by PromptSpend</title>
<style>${EMBED_CSS}</style>
</head>
<body><main><h1>Prices are not available right now</h1>
<p class="from"><a href="${escapeHtml(siteOrigin)}/" target="_blank" rel="noopener">Open the calculator on PromptSpend</a></p></main></body>
</html>
`;

/**
 * The only policy of ours that lets another site frame a page. Everything else
 * in it is shut: no request of any kind, no form, no base address, and only the
 * one style and one script above, by hash. The sandbox gives the document an
 * origin of its own even when it is opened by itself, so it can reach no cookie
 * or storage, ours or anybody's.
 */
export const embedPolicy = (scriptHash: string, styleHash: string): string =>
  [
    "default-src 'none'",
    `script-src '${scriptHash}'`,
    `style-src '${styleHash}'`,
    "base-uri 'none'",
    "form-action 'none'",
    'frame-ancestors *',
    `sandbox ${EMBED_SANDBOX}`,
  ].join('; ');
