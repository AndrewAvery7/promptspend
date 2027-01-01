#!/usr/bin/env node
/**
 * Puts the store captions and a plain device outline around real screens.
 *
 *   node apps/mobile/scripts/store-pictures.mjs <folder with screens> <output folder>
 *
 * The folder holds screenshots named as in PICTURES below, taken from the
 * build that is being submitted (docs/STORE_SCREENSHOTS.md). A missing screen
 * is skipped and named, never drawn.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const FONT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'assets',
  'fonts',
  'space-grotesk-700.ttf',
);
const CAPTIONS = [
  ['home', 'Know your AI bill\nbefore you build'],
  ['compare', 'Compare four\nmodels. Free.'],
  ['paste', 'Paste a prompt.\nIt stays on your phone.'],
  ['images', 'Text, images\nand video'],
  ['source', 'Every price\nshows its source'],
  ['dark', 'Made for\ndark mode, too'],
];
const SIZES = {
  // Apple 6.9-inch, Apple 13-inch, Google phone.
  iphone: { width: 1320, height: 2868, captions: CAPTIONS },
  ipad: {
    width: 2752,
    height: 2064,
    captions: [
      ['estimate', 'Know your AI bill before you build'],
      ['compare', 'Compare four models. Free.'],
    ],
  },
  android: { width: 1080, height: 1920, captions: CAPTIONS },
};

const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;

function page({ caption, height, screen, width }) {
  const wide = width > height;
  const unit = Math.min(width, height) / 100;
  return `<!doctype html><style>
    @font-face { font-family: Caption; src: url(${data(FONT, 'font/ttf')}); }
    * { box-sizing: border-box; margin: 0; }
    body { width: ${width}px; height: ${height}px; background: #EBEFF5; overflow: hidden;
      display: flex; flex-direction: column; align-items: center; }
    h1 { font: 700 ${unit * (wide ? 5 : 7.6)}px/1.18 Caption; color: #15181D; text-align: center;
      white-space: pre-line; padding: ${unit * (wide ? 6 : 13)}px 0 ${unit * (wide ? 5 : 8)}px; }
    img { display: block; width: ${wide ? 84 : 82}%; border: ${unit * 1.6}px solid #15181D;
      border-bottom-width: 0; border-radius: ${unit * (wide ? 4 : 11)}px ${unit * (wide ? 4 : 11)}px 0 0; }
  </style><h1>${caption}</h1><img src="${data(screen, 'image/png')}">`;
}

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error('Usage: store-pictures.mjs <folder with screens> <output folder>');
  process.exit(2);
}
mkdirSync(to, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [device, { captions, height, width }] of Object.entries(SIZES)) {
    const tab = await browser.newPage({ viewport: { width, height } });
    for (const [index, [name, caption]] of captions.entries()) {
      const screen = join(from, `${device}-${name}.png`);
      if (!existsSync(screen)) {
        console.log(`• missing ${device}-${name}.png`);
        continue;
      }
      await tab.setContent(page({ caption, height, screen, width }));
      await tab.evaluate(() => document.fonts.ready);
      // A JPEG has no transparency, which both stores refuse.
      await tab.screenshot({
        path: join(to, `${device}-${index + 1}-${name}.jpg`),
        quality: 95,
        type: 'jpeg',
      });
      console.log(`✓ ${device}-${index + 1}-${name}.jpg ${width} × ${height}`);
    }
    await tab.close();
  }
} finally {
  await browser.close();
}
