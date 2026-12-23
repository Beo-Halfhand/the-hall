#!/usr/bin/env node
// ship-strip.mjs: takes comments out of a BUILT folder (dist/) before it is served. The repo keeps every comment;
// only the copy that visitors download loses them: build notes don't belong in a page's source.
//
//   node scripts/ship-strip.mjs <dir>            strip in place; prints one summary line
//   node scripts/ship-strip.mjs <dir> --check    change nothing; exit 1 if a file still holds a comment or a backup file
//   --keep <path>[,<path>]   files served to be READ as source (an agent example a page shows and people download): left
//                            exactly as they are, comments and all. A path is a file or a folder/ prefix inside <dir>.
//
// What it does, file by file:
//   *.js, *.mjs   esbuild re-prints the code without comments (legal comments too) and without whitespace. No renaming
//                 and no syntax changes: the code runs the same, and strings and template literals are untouched ("// x"
//                 inside a string stays). Whitespace goes too because esbuild's plain printer keeps comments that sit
//                 inside objects, arrays, call arguments and switch blocks (outside review 12-07, H1); its whitespace
//                 printer keeps none, so a second run changes nothing and --check can trust that.
//   *.css         the same, with esbuild's CSS printer.
//   *.html        <!-- comments --> between tags go (never inside a tag's attributes, and <!--> / <!---> are empty
//                 comments, as browsers read them); whitespace is left alone. <textarea>, <title>, <xmp> and <noscript>
//                 are left exactly as they are (their text is shown, not parsed). Each inline classic or module <script>
//                 and each <style> is re-printed like a file, unless re-printing would make a new "<!--", "<script" or
//                 "</script" ("\x3c!--" printed as "<!--"; a browser reads those specially inside a script: the
//                 original is kept and listed). JSON scripts
//                 (ld+json, importmap) and <script src> tags are left as they are.
//   backups       *.bak*, *.orig, *.old, *.swp, *~ and .DS_Store are removed from the built folder (never from the repo):
//                 a copy of a page from before an edit is still served if it sits in the folder (12-07: counter.html.bak-…).
// A file this step can't strip (esbuild can't parse it, or it isn't UTF-8) stops the deploy (exit 1) and is named: a
// file shipped with its comments is a quiet pass otherwise (review M3). Use --keep for a file that must ship as it is.
// Exit 0 ok, 1 a file couldn't be stripped or --check found something, 2 usage or no esbuild.
// esbuild comes from ./node_modules (wrangler ships it), or ESBUILD_FROM=<folder with node_modules/esbuild>.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const BACKUP = /(?:^|\/)(?:[^/]*\.(?:bak|orig|old|swp)(?:[-._][^/]*)?|[^/]*~|\.DS_Store|[^/]*\.strip-tmp)$/i;   // 12-18: + a strip's own temp file left by a killed run
const JSX = /\.(?:m?js)$/i, CSS = /\.css$/i, HTML = /\.html?$/i;

export function loadEsbuild(from = process.env.ESBUILD_FROM || process.cwd()) {
  try { return createRequire(path.join(path.resolve(from), 'package.json'))('esbuild'); }
  catch (e) { throw Object.assign(new Error(`esbuild not found under ${from} (set ESBUILD_FROM): ${e.message}`), { usage: true }); }
}

const walk = (root, d = '') => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  return e.isDirectory() ? walk(root, p) : e.isFile() ? [p] : [];
});

const OPTS = { legalComments: 'none', charset: 'utf8', minifyWhitespace: true };   // no format: import/export and classic scripts print as they are
export const stripJs = (ES, code) => ES.transformSync(code, { loader: 'js', ...OPTS }).code;
export const stripCss = (ES, code) => ES.transformSync(code, { loader: 'css', ...OPTS }).code;
const unsafeCount = (code) => (code.match(/<!--|<\/?script/gi) ?? []).length;   // inside a <script>, these change how the browser finds its end

// One pass over the page, in the order the browser reads it (12-18, outside review A-7): a comment is cut whole, even
// one that wraps a <script> (its note goes too); a comment ends at "-->" or "--!>", as in a browser; tags are kept as
// they are (a "<!--" inside a quoted attribute is the attribute's text); elements whose content isn't markup (script,
// style: re-printed; textarea, title, xmp, noscript: left as they are) are taken whole, so a "<!--" inside them stays.
// Conditional comments (<!--[if …]>) are kept. An unclosed "<!--" is left: the browser hides the rest of the page anyway.
const HTML_PARTS = /(<!--(?:-?>|(?!\[if)[\s\S]*?--!?>))|<(script|style|textarea|title|xmp|noscript)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\2\s*>|<[A-Za-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/gi;

/** Strip one HTML page. Returns { html, warn[], kept[] }. */
export function stripHtml(ES, html) {
  const warn = [], kept = [];
  const out = [];
  let last = 0, m;
  HTML_PARTS.lastIndex = 0;
  while ((m = HTML_PARTS.exec(html))) {
    out.push(html.slice(last, m.index));
    const [whole, comment, tag, attrs, body] = m;
    last = m.index + whole.length;
    if (comment) continue;                       // a comment: cut
    if (!tag) { out.push(whole); continue; }     // an ordinary tag: kept
    let next = whole;
    if (body.trim() && /^(script|style)$/i.test(tag)) {
      const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? '').toLowerCase();
      try {
        if (tag.toLowerCase() === 'style') { const c = stripCss(ES, body); next = /<\/style/i.test(c) ? whole : `<style${attrs}>${c}</style>`; }
        else if (/\bsrc\s*=/.test(attrs)) next = whole;
        else if (!type || type === 'text/javascript' || type === 'application/javascript' || type === 'module') {
          const c = stripJs(ES, body);
          if (unsafeCount(c) <= unsafeCount(body)) next = `<script${attrs}>${c}</script>`;   // no new "<!--" / "<script" made by re-printing
          else kept.push('an inline <script> (re-printed, it would hold "<!--" or "<script")');   // the original works: keep it; the gate still reads it
        }
      } catch (e) { warn.push(`inline <${tag}> could not be parsed (${String(e.message).split('\n')[0].slice(0, 120)})`); }
    }
    out.push(next);
  }
  out.push(html.slice(last));
  return { html: out.join(''), warn, kept };
}

export function stripDir(root, { check = false, ES = null, keep = [] } = {}) {
  const res = { js: 0, css: 0, html: 0, removed: [], changed: 0, warn: [], left: [], keptAsIs: [] };
  const files = walk(root);
  if (!files.length) throw Object.assign(new Error(`${root} holds no files`), { usage: true });
  ES ??= loadEsbuild();
  for (const f of files) {
    const full = path.join(root, f);
    if (BACKUP.test(f)) { if (check) res.left.push(`${f}: backup file`); else { fs.rmSync(full, { force: true }); res.removed.push(f); } continue; }   // force: a leftover x.js.strip-tmp is already renamed away if x.js was stripped first
    const kind = JSX.test(f) ? 'js' : CSS.test(f) ? 'css' : HTML.test(f) ? 'html' : null;
    if (!kind) continue;
    const rel = f.split(path.sep).join('/');
    if (keep.some((k) => rel === k || (k.endsWith('/') && rel.startsWith(k)))) { res.kept = (res.kept ?? 0) + 1; continue; }
    res[kind]++;
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(full)); }
    catch { res.warn.push(`${f}: not UTF-8, so it can't be re-printed safely`); continue; }
    if (check) {   // a stripped file prints the same again; one that doesn't still holds a comment (or was never stripped)
      try { const again = kind === 'js' ? stripJs(ES, text) : kind === 'css' ? stripCss(ES, text) : stripHtml(ES, text).html; if (again !== text) res.left.push(`${f}: not stripped (holds a comment)`); }
      catch { res.left.push(`${f}: could not be parsed, so not stripped`); }
      continue;
    }
    let next = text;
    try {
      if (kind === 'js') next = stripJs(ES, text);
      else if (kind === 'css') next = stripCss(ES, text);
      else { const h = stripHtml(ES, text); next = h.html; for (const w of h.warn) res.warn.push(`${f}: ${w}`); for (const k of h.kept) res.keptAsIs.push(`${f}: ${k}`); }
    } catch (e) { res.warn.push(`${f}: could not be parsed (${String(e.message).split('\n')[0].slice(0, 120)})`); continue; }
    if (next !== text) { fs.writeFileSync(full + '.strip-tmp', next); fs.renameSync(full + '.strip-tmp', full); res.changed++; }
  }
  return res;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), check = args.includes('--check'), ki = args.indexOf('--keep');
  const keep = ki >= 0 ? String(args[ki + 1] ?? '').split(',').filter(Boolean) : [];
  const pos = args.filter((a, i) => !a.startsWith('--') && !(ki >= 0 && i === ki + 1));
  if (pos.length !== 1 || args.some((a) => a.startsWith('--') && !['--check', '--keep'].includes(a)) || (ki >= 0 && !keep.length)) { console.error('usage: ship-strip.mjs <built folder> [--check] [--keep <path>[,<path>]]'); process.exit(2); }
  const root = path.resolve(pos[0]);
  if (!fs.existsSync(root)) { console.error(`ship-strip: no folder ${pos[0]}`); process.exit(2); }
  let r; try { r = stripDir(root, { check, keep }); } catch (e) { if (!e.usage) throw e; console.error(`ship-strip: ${e.message}`); process.exit(2); }
  for (const w of r.warn) console.error(`ship-strip: could not strip ${w}`);
  for (const f of r.removed) console.log(`ship-strip: removed backup file ${f}`);
  for (const k of r.keptAsIs) console.log(`ship-strip: left as it was: ${k}`);
  if (check) { for (const l of r.left) console.log(`ship-strip: ${l}`); console.log(`ship-strip: --check ${r.left.length ? `${r.left.length} problem(s)` : 'clean'} · ${r.js} js · ${r.css} css · ${r.html} html`); process.exit(r.left.length ? 1 : 0); }
  console.log(`ship-strip: comments out of ${r.changed} file(s) · ${r.js} js · ${r.css} css · ${r.html} html · ${r.removed.length} backup file(s) removed${r.kept ? ` · ${r.kept} kept as source` : ''}${r.warn.length ? ` · ${r.warn.length} file(s) could not be stripped, the deploy stops` : ''}`);
  process.exit(r.warn.length ? 1 : 0);
}
