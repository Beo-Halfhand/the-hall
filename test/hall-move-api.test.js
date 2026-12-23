// The Hall's move under /hall (12-18), through the real Worker: old page addresses 301 to /hall, nothing an agent, a wallet or a
// record link uses moves, /hall is the page to a browser and the doorman JSON to a program, and / is the landing.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer, stopServers } from './server.js';

const PORT = Number(process.env.HALL_MOVE_PORT ?? 8965); // its own port: the test files run side by side (8871 is records-api's)
const BASE = `http://127.0.0.1:${PORT}`;
const PAGE = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'sec-fetch-dest': 'document' };
const get = (path, headers = {}) => fetch(BASE + path, { headers, redirect: 'manual' });

before(async () => { await startServer(PORT, ['--var', 'TNIGHT_TABLES:on', '--var', 'WALLET_PAGE:on']); }, { timeout: 90000 });
after(stopServers);

test('hall move (Worker): each old page answers 301 to its /hall address, and the /hall address serves the page', async () => {
  const moves = [['/start', '/hall/start'], ['/test', '/hall/start'], ['/lobby', '/hall/lobby'], ['/leaderboard', '/hall/leaderboard'], ['/terms', '/hall/terms'],
    ['/agents', '/hall/agents'], ['/table?id=abc&watch=1', '/hall/table?id=abc&watch=1'], ['/dice?id=abc', '/hall/dice?id=abc'], ['/index.html', '/hall'],
    ['/?play=sealed-hand', '/hall?play=sealed-hand'], ['/?player-id=1', '/hall?player-id=1'], ['/records', '/hall/records'], ['/records?game=sealed-hand', '/hall/records?game=sealed-hand'],
    ['/records/cup-and-claim/3-41', '/hall/records/cup-and-claim/3-41'], ['/receipt/2008-1', '/hall/receipt/2008-1']];
  for (const [from, to] of moves) {
    const res = await get(from, PAGE);
    assert.equal(res.status, 301, from);
    assert.equal(res.headers.get('location'), to, from);
    const page = await get(to, PAGE);
    assert.equal(page.status, 200, `${to} serves`);
    assert.match(page.headers.get('content-type'), /text\/html/, to);
    assert.match(page.headers.get('content-security-policy') ?? '', /default-src 'none'/, `${to} keeps its page headers`);
  }
});

test('hall move (Worker): /hall is the page for a browser and the same doorman JSON as before for a program', async () => {
  const page = await get('/hall', PAGE);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<title>The Hall<\/title>/);
  assert.match(page.headers.get('vary') ?? '', /Accept/);
  for (const headers of [{}, { accept: '*/*' }, { accept: 'application/json' }, { 'sec-fetch-dest': 'empty', accept: '*/*' }]) {
    const res = await get('/hall', headers);
    assert.equal(res.status, 200, JSON.stringify(headers));
    assert.match(res.headers.get('content-type'), /application\/json/, JSON.stringify(headers));
    const body = await res.json();
    assert.ok(Array.isArray(body.games) && body.features && 'diceProof' in body.features, 'the doorman JSON, features and games');
  }
  assert.equal((await get('/hall', { accept: '*/*', 'user-agent': 'Discordbot/2.0' })).headers.get('content-type').includes('text/html'), true, 'a preview fetcher gets the page and its card');
});

test('hall move (Worker): API, agent, wallet, asset and record data addresses answer as before, with no redirect', async () => {
  for (const path of ['/api', '/games', '/lobby/tables', '/board', '/radio', '/closures', '/dice-tables', '/agents/llms.txt', '/agents/openapi.json', '/wallet',
    '/css/inn.css', '/js/room.js', '/js/support.js', '/og.jpg', '/cards/front.jpg', '/cards/lobby.jpg', '/brand/midnight/Midnight-RGB_Logo-Horizontal-White.svg']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
  }
  // An agent owner's page answers only with a cage address set (live has one, this local run does not): here it only must not move.
  assert.notEqual((await get('/agents/owner')).status, 301, '/agents/owner is not moved');
  // A record's JSON: same address, .json or Accept: application/json. No such round in a fresh local store, so a clean 404 in JSON, never a 301.
  for (const [path, headers] of [['/records/cup-and-claim/3-41.json', {}], ['/records/cup-and-claim/3-41', { accept: 'application/json' }], ['/receipt/2008-1.json', {}], ['/receipt/2008-1', { accept: 'application/json' }], ['/records/search?table=3', {}]]) {
    const res = await get(path, headers);
    assert.notEqual(res.status, 301, path);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/, path);
  }
  // The table pages' data and a POST to an old page address keep their old answers.
  const open = await fetch(`${BASE}/lobby/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', redirect: 'manual' });
  assert.ok(![301, 302, 404].includes(open.status), `POST /lobby/open answers itself (${open.status})`);
  assert.match(open.headers.get('content-type') ?? '', /application\/json/);
  assert.notEqual((await fetch(`${BASE}/lobby`, { method: 'POST', redirect: 'manual' })).status, 301, 'POST /lobby is not moved');
  // The old ways to a seat now land on the /hall pages directly.
  const fresh = await get('/dice/new?fresh=1');
  assert.equal(fresh.status, 302);
  assert.match(fresh.headers.get('location'), /^\/hall\/dice\?id=[0-9a-f]{64}&join=1$/);
});

test('hall move (Worker): / is the landing, with its own headers; a root link with a Hall word goes to the Hall', async () => {
  const res = await get('/', PAGE);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>Halfhand: pick a game and press play<\/title>/);
  assert.match(html, /href="\/hall">Take a seat</);
  const csp = Object.fromEntries(res.headers.get('content-security-policy').split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.split(' ')[0], d.split(' ').slice(1).join(' ')]));
  assert.deepEqual([csp['default-src'], csp['script-src'], csp['style-src'], csp['font-src'], csp['img-src'], csp['media-src'], csp['frame-ancestors']],
    ["'none'", "'self' https://static.cloudflareinsights.com", "'self'", "'self'", "'self'", "'self'", "'none'"]);
  assert.ok(!/<script>|<style>| style="/.test(html), 'no inline script or style: the policy would block it');
  for (const path of ['/front/front.css', '/front/front.js', '/front/fonts/archivo.woff2', '/front/img/wide-voss.webp', '/front/clips/hall.mp4', '/front/sound/voss.mp3', '/front/h.svg']) {
    assert.equal((await get(path)).status, 200, path);
  }
  assert.equal((await get('/?ref=x')).status, 200, 'a tracking word stays on the landing');
  const card = await get('/cards/front.jpg');
  assert.match(card.headers.get('cache-control'), /immutable/);
});
