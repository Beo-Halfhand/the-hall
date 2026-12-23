// The Hall's move under /hall (12-18): old page addresses send a 301 there, the API and the data stay where they were,
// and /hall is the page for a browser and the doorman's JSON for a program.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hallPageFile, oldPageRedirect, wantsHallPage } from '../src/platform/hall-paths.js';

const req = (path, { method = 'GET', headers = {} } = {}) => new Request(`https://halfhand.app${path}`, { method, headers });
const where = (res) => res && [res.status, res.headers.get('location')];

test('hall move: every old Hall page sends a 301 to its /hall address, query kept', () => {
  const cases = {
    '/start': '/hall/start', '/test': '/hall/start', '/lobby': '/hall/lobby', '/leaderboard': '/hall/leaderboard', '/terms': '/hall/terms',
    '/agents': '/hall/agents', '/agents.html': '/hall/agents', '/index.html': '/hall', '/hall.html': '/hall', '/hall/': '/hall',
    '/table?id=abc&watch=1': '/hall/table?id=abc&watch=1', '/dice?id=x&join=1&buyin=50': '/hall/dice?id=x&join=1&buyin=50',
    '/table.html?id=abc': '/hall/table?id=abc', '/?play=sealed-hand': '/hall?play=sealed-hand', '/?play=cup-and-claim': '/hall?play=cup-and-claim',
    '/?player-id=1': '/hall?player-id=1', '/?mode=tnight': '/hall?mode=tnight', '/?anchor=lock&play=cup-and-claim': '/hall?anchor=lock&play=cup-and-claim',
  };
  for (const [from, to] of Object.entries(cases)) assert.deepEqual(where(oldPageRedirect(req(from))), [301, to], from);
  assert.deepEqual(where(oldPageRedirect(req('/lobby', { method: 'HEAD' }))), [301, '/hall/lobby'], 'HEAD moves too');
  assert.match(oldPageRedirect(req('/lobby')).headers.get('cache-control'), /max-age=600\b/, 'browsers keep the 301 for 10 minutes only, so a rollback is safe soon after');
});

test('hall move: the root is the landing, and nothing the API, agents, wallet or assets use moves', () => {
  for (const path of ['/', '/?ref=x', '/?utm_source=x', '/hall', '/hall/lobby', '/api', '/games', '/hall?play=sealed-hand', '/lobby/tables', '/watch/sealed-hand/3',
    '/agents/llms.txt', '/agents/openapi.json', '/agents/owner', '/wallet', '/wallet?door=1', '/recover', '/tables/abc', '/dice-tables/abc',
    '/dice/new', '/records/search?table=3', '/records/cup-and-claim/3-41.json', '/receipt/2008-1.json', '/board', '/radio', '/closures',
    '/door/me', '/indexer/graphql', '/judge/tables', '/players/me', '/css/inn.css', '/js/room.js', '/og.jpg', '/cards/lobby.jpg', '/front/app.js']) {
    assert.equal(oldPageRedirect(req(path)), null, path);
  }
  for (const path of ['/lobby', '/table', '/start']) assert.equal(oldPageRedirect(req(path, { method: 'POST' })), null, `POST ${path} keeps its old answer`);
});

test('hall move: each /hall page is served from the same file as before', () => {
  assert.deepEqual(['/hall', '/hall/start', '/hall/lobby', '/hall/table', '/hall/dice', '/hall/leaderboard', '/hall/terms', '/hall/agents'].map(hallPageFile),
    ['/hall', '/test', '/lobby', '/table', '/dice', '/leaderboard', '/terms', '/agents']);
  for (const path of ['/hall/wallet', '/hall/api', '/hall/x', '/hall/agents/llms.txt', '/hall/../table']) assert.equal(hallPageFile(path), null, path);
});

test('hall move: /hall is the page for a browser and the doorman JSON for a program', () => {
  const page = (headers, method) => wantsHallPage(req('/hall', { headers, method }));
  // a browser opening the address
  assert.equal(page({ 'sec-fetch-dest': 'document', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }), true);
  assert.equal(page({ accept: 'text/html,*/*' }), true, 'no fetch metadata, but asks for HTML (a link checker, old browsers)');
  assert.equal(page({ accept: 'text/html,*/*' }, 'HEAD'), true);
  // link-preview fetchers that ask for anything
  assert.equal(page({ accept: '*/*', 'user-agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' }), true);
  assert.equal(page({ 'user-agent': 'Twitterbot/1.0' }), true);
  // the Hall's own pages: fetch('/hall') and api('GET', '/hall')
  assert.equal(page({ 'sec-fetch-dest': 'empty', accept: '*/*' }), false);
  assert.equal(page({ 'sec-fetch-dest': 'empty', accept: 'application/json' }), false);
  // agents and services
  assert.equal(page({ accept: '*/*', 'user-agent': 'curl/8.7.1' }), false);
  assert.equal(page({ accept: '*/*', 'user-agent': 'python-requests/2.32' }), false);
  assert.equal(page({}), false, 'node fetch with no headers');
  assert.equal(page({ accept: 'application/json', 'user-agent': 'page-check/0.1' }), false, "a program checking the dice-house status");
  assert.equal(page({ accept: 'application/json', 'user-agent': 'Discordbot/2.0' }), false, 'asking for JSON always gets JSON');
  assert.equal(page({ 'sec-fetch-dest': 'document' }, 'POST'), false);
});
