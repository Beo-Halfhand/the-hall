#!/usr/bin/env node
// link-cards.mjs: every page we hand out as its own link gets its own link card (the picture X, Discord and the rest show).
// A card is a real screenshot of the page at 1200x630 with the page's name set on it, large enough to read as a thumbnail.
// The bottom quarter of every card is left empty (no text): X prints its own title there, over the picture.
//
//   node scripts/link-cards.mjs                  shoot every card in the manifest, then stamp the pages
//   node scripts/link-cards.mjs --only counter   shoot only cards whose slug contains "counter", then stamp
//   node scripts/link-cards.mjs --stamp          no screenshots: only (re)write the tags in the pages from the images on disk
//   node scripts/link-cards.mjs --check          change nothing; exit 1 if a page's tags or its image are missing or out of date
//   --manifest <file>   default scripts/link-cards.json        --base <url>   shoot another origin (a preview) instead
//
// The manifest (see link-cards.json): { site, base, out, public, font, cards: [{ slug, path, file, title, ... }] }.
//   slug   the image's name: <out>/<slug>.jpg                 path  the page's address on the site
//   file   the page's HTML under <public> to stamp (leave out for pages another builder writes, e.g. /city/)
//   title  the words on the card       kicker  the small line (default: the address)
//   image  use this existing picture instead of a screenshot (the two home cards are drawn art)
//   ogTitle / description / alt        override what the tags say (default: the page's own <title> and description)
//   url    the address og:url names, if not path; false leaves og:url out (a page served at many addresses, e.g. a receipt)
//   width  the browser width for the shot (default 800; the height follows from 1200x630)    y  scroll down this far first
//   shot   the address to screenshot, if not path (a table to watch for /table, a real receipt for the receipt page)
//   hide   CSS selectors to hide for the shot       wait  extra milliseconds before the shot
//
// Stamping writes og:title, og:description, og:url, og:image and twitter:card/title/description/image into the page, and
// og:image and twitter:image are always the SAME file with ?v=<the first 10 of its sha256>, so a new picture is a new address
// and no crawler keeps the old one. It also writes <out>/cards.json (path -> image address) for other builders.
// Playwright comes from this repo, or from another checkout named in PLAYWRIGHT_DIR. No keys are read.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes(k);
const manifestPath = path.resolve(ROOT, opt('--manifest', 'scripts/link-cards.json'));
const M = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const BASE = (opt('--base', M.base)).replace(/\/$/, '');
const OUT = path.resolve(ROOT, M.out);
const PUB = path.resolve(ROOT, M.public);
const W = 1200, H = 630;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const imgFile = (c) => (c.image ? path.join(PUB, c.image) : path.join(OUT, `${c.slug}.jpg`));
const imgUrl = (c) => {
  const f = imgFile(c);
  const v = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 10);
  return `${M.site}/${path.relative(PUB, f).split(path.sep).join('/')}?v=${v}`;
};

async function shoot(cards) {
  let chromium = null;
  for (const dir of [ROOT, process.env.PLAYWRIGHT_DIR].filter(Boolean)) {
    try { ({ chromium } = createRequire(path.join(dir, 'package.json'))('playwright-core')); break; } catch {}
  }
  if (!chromium) throw new Error('playwright-core not found (npm install here)');
  const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: 'chrome' }));
  fs.mkdirSync(OUT, { recursive: true });
  for (const c of cards) {
    const w = c.width || 800, scale = W / w, h = Math.round(H / scale);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, bypassCSP: true, reducedMotion: 'reduce', colorScheme: c.scheme || M.scheme || 'dark' });
    const page = await ctx.newPage();
    await page.goto(BASE + (c.shot || c.path), { waitUntil: 'networkidle', timeout: 45000 }).catch(() => page.waitForLoadState('load'));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(c.wait ?? 600);
    if (c.y) await page.evaluate((y) => window.scrollTo(0, y), c.y);
    const font = c.font || M.font;
    await page.evaluate(({ c, font, scale, hide }) => {
      for (const sel of hide) for (const el of document.querySelectorAll(sel)) el.style.setProperty('visibility', 'hidden', 'important');
      const px = (n) => `${n / scale}px`; // sizes below are in card pixels (1200x630)
      // X lays its own title over the bottom-left of a large card, so the bottom quarter of the image carries no text at all:
      // the page shows at the top, our title sits in the middle, and the band runs on, empty, to the bottom edge (Beo, 11-13).
      const CLEAR = 158;
      const band = document.createElement('div');
      band.style.cssText = `position:fixed;left:0;right:0;bottom:0;z-index:2147483647;box-sizing:border-box;margin:0;padding:${px(8)} ${px(56)} ${px(CLEAR + 14)};background:#06070d;opacity:1;pointer-events:none;text-align:left;`;
      const fade = document.createElement('div');
      fade.style.cssText = `position:absolute;left:0;right:0;bottom:100%;height:${px(56)};background:linear-gradient(to bottom,rgba(6,7,13,0),#06070d);`;
      band.append(fade);
      const t = document.createElement('div');
      t.textContent = c.title;
      t.style.cssText = `font:700 ${px(c.titleSize || 84)}/1.04 ${font};color:#fff;letter-spacing:-0.01em;margin:0;text-shadow:0 ${px(2)} ${px(18)} rgba(0,0,0,.7);overflow-wrap:normal;word-break:normal;`;
      const k = document.createElement('div');
      k.textContent = c.kicker;
      k.style.cssText = `font:600 ${px(30)}/1.2 ${font};color:${c.accent};margin:${px(14)} 0 0;letter-spacing:.02em;`;
      band.append(t, k);
      document.documentElement.append(band);
    }, { c: { title: c.title, kicker: c.kicker || (M.site.replace(/^https?:\/\//, '') + c.path.replace(/\/$/, '')), titleSize: c.titleSize, accent: c.accent || M.accent || '#9fb4ff' }, font, scale, hide: [...(M.hide || []), ...(c.hide || [])] });
    await page.waitForTimeout(150);
    const buf = await page.screenshot({ type: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: w, height: h } });
    fs.writeFileSync(path.join(OUT, `${c.slug}.jpg`), buf);
    console.log(`shot  ${c.slug}.jpg  ${Math.round(buf.length / 1024)} KB  ${BASE}${c.shot || c.path}`);
    await ctx.close();
  }
  await browser.close();
}

const TAG = /^[ \t]*<meta (?:property="og:[^"]+"|name="twitter:[^"]+")[^>]*>[ \t]*\r?\n/gm;
function stamped(html, c) {
  // The tags go right after the page's description; a page with none gets one from the manifest, after its <title>.
  const DESC = /^([ \t]*)<meta name="description" content="([^"]*)">[ \t]*\r?\n/m, TITLE = /^([ \t]*)<title>([^<]*)<\/title>[ \t]*\r?\n/m;
  const descLine = html.match(DESC), titleLine = html.match(TITLE);
  if (!titleLine) throw new Error(`${c.file}: no <title> on a line of its own`);
  if (!descLine && !c.description) throw new Error(`${c.file}: no <meta name="description">; give the card a "description" in the manifest`);
  const ind = (descLine || titleLine)[1];
  const title = c.ogTitle ? esc(c.ogTitle) : titleLine[2];
  const desc = c.description ? esc(c.description) : descLine[2];
  const img = imgUrl(c), alt = esc(c.alt || `${c.title}: the page at ${M.site.replace(/^https?:\/\//, '')}${c.path}, with its name set over it.`);
  const block = [
    `<meta property="og:title" content="${title}">`, `<meta property="og:description" content="${desc}">`,
    '<meta property="og:type" content="website">', `<meta property="og:site_name" content="${esc(M.siteName)}">`,
    c.url === false ? null : `<meta property="og:url" content="${M.site}${c.url || c.path}">`, `<meta property="og:image" content="${img}">`,
    '<meta property="og:image:type" content="image/jpeg">', `<meta property="og:image:width" content="${W}">`, `<meta property="og:image:height" content="${H}">`,
    `<meta property="og:image:alt" content="${alt}">`, '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`, `<meta name="twitter:description" content="${desc}">`,
    `<meta name="twitter:image" content="${img}">`, `<meta name="twitter:image:alt" content="${alt}">`,
  ].filter(Boolean).map((l) => ind + l + '\n').join('');
  const out = html.replace(TAG, ''), newDesc = `${ind}<meta name="description" content="${desc}">\n`;
  return descLine ? out.replace(DESC, () => newDesc + block) : out.replace(TITLE, (m) => m + newDesc + block);
}

const only = opt('--only');
const cards = M.cards.filter((c) => !only || c.slug.includes(only));
if (!has('--stamp') && !has('--check')) await shoot(cards.filter((c) => !c.image));

let bad = 0, wrote = 0;
const index = {};
for (const c of M.cards) {
  if (!fs.existsSync(imgFile(c))) { console.log(`MISSING image for ${c.path}: ${path.relative(ROOT, imgFile(c))}`); bad++; continue; }
  index[c.path] = imgUrl(c);
  if (!c.file) continue;
  const fp = path.join(PUB, c.file), html = fs.readFileSync(fp, 'utf8'), next = stamped(html, c);
  if (next === html) continue;
  if (has('--check')) { console.log(`OUT OF DATE tags in ${c.file}`); bad++; } else { fs.writeFileSync(fp, next); wrote++; console.log(`stamp ${c.file}`); }
}
const idx = JSON.stringify({ about: 'Link cards: page path -> the card image (og:image and twitter:image, the same file). Written by scripts/link-cards.mjs.', cards: index }, null, 1) + '\n';
const idxPath = path.join(OUT, 'cards.json');
const oldIdx = fs.existsSync(idxPath) ? fs.readFileSync(idxPath, 'utf8') : '';
if (idx !== oldIdx) { if (has('--check')) { console.log('OUT OF DATE cards.json'); bad++; } else { fs.writeFileSync(idxPath, idx); wrote++; } }
console.log(has('--check') ? (bad ? `link cards: ${bad} problem(s)` : `link cards: ${M.cards.length} cards, all pages stamped`) : `link cards: ${M.cards.length} cards, ${wrote} file(s) written${bad ? `, ${bad} missing` : ''}`);
process.exit(bad ? 1 : 0);
