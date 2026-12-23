// Lace on the cage page (11-12): who proves for a wallet without getProvingProvider, one connect request per wallet, and the
// connector's own error codes in plain words. No wallet and no network: the prover is checked with stand-in wallets, and the
// HTTP path is checked up to the point where it would post to a proof server.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

import {
  APPROVAL_PATIENCE_MS, DEFAULT_PROVER, ONE_AM_SHARE_MS, connectorCode, explainTrouble, isLocalProver, proverChoice, sharesPending,
} from '../public/js/wallet-core.js';

const LACE = { id: 'io.lace.wallet', name: 'Lace', is1am: false };
const ONE_AM = { id: 'com.midnight.1am', name: '1AM', is1am: true };
const proves = { getProvingProvider: async () => ({}) };

// ---------- who proves ----------

test('a wallet with getProvingProvider proves for the page, as 1AM always has: the settings are not needed', () => {
  assert.deepEqual(proverChoice(proves, null, '1AM'), { path: 'wallet' });
  assert.deepEqual(proverChoice(proves, { proverServerUri: 'https://prover.example.com' }, '1AM'), { path: 'wallet' }, 'what it names is its own business');
});

test('a wallet without it: the local proof server it names, or localhost:6300 when it names none (Midnight forum workaround)', () => {
  assert.deepEqual(proverChoice({}, { proverServerUri: 'http://localhost:6300' }, 'Lace'), { path: 'http', uri: 'http://localhost:6300', named: true });
  assert.deepEqual(proverChoice({}, { proverServerUri: 'http://127.0.0.1:6300/' }, 'Lace'), { path: 'http', uri: 'http://127.0.0.1:6300', named: true });
  assert.deepEqual(proverChoice({}, { proverServerUri: undefined }, 'Lace'), { path: 'http', uri: DEFAULT_PROVER, named: false });
  assert.deepEqual(proverChoice({}, { proverServerUri: '  ' }, 'Lace'), { path: 'http', uri: DEFAULT_PROVER, named: false });
  assert.deepEqual(proverChoice({}, null, 'Lace'), { path: 'http', uri: DEFAULT_PROVER, named: false }, 'settings unread: the default');
  assert.deepEqual(proverChoice({ getProvingProvider: 'not a function' }, null, 'Lace'), { path: 'http', uri: DEFAULT_PROVER, named: false });
});

test('the player key never goes to a prover off this computer, or one the page’s CSP would block', () => {
  for (const uri of ['https://prover.example.com', 'http://prover.example.com:6300', 'https://localhost:6300', 'http://localhost:6301', 'http://localhost', 'http://user:pw@localhost:6300', 'http://localhost:6300/prove', 'not a url']) {
    const c = proverChoice({}, { proverServerUri: uri }, 'Lace');
    assert.equal(c.path, 'refuse', uri);
    assert.match(c.why, /Lace can’t prove for a page/);
    assert.match(c.why, /player key/);
    assert.match(c.why, /use 1AM/);
  }
  assert.equal(isLocalProver('http://localhost:6300'), true);
  assert.equal(isLocalProver('http://127.0.0.1:6300'), true);
  assert.equal(isLocalProver('http://[::1]:6300'), false, 'not in the CSP');
});

test('the wallet page’s CSP lets the page reach exactly the provers proverChoice allows', async () => {
  const { withWalletHeaders } = await import('../src/platform/http.js');
  const csp = withWalletHeaders(new Response('x')).headers.get('content-security-policy');
  const connect = /connect-src ([^;]+)/.exec(csp)[1].split(' ');
  assert.ok(connect.includes('http://localhost:6300') && connect.includes('http://127.0.0.1:6300'));
  assert.ok(!connect.some((s) => /^http:\/\/(localhost|127\.0\.0\.1):\*$/.test(s)), 'no other local port');
});

// ---------- one request per wallet ----------

test('Lace: a click or Try again while its window is open waits on the same request, never a second window', () => {
  const now = 1_000_000;
  const p = { id: LACE.id, at: now - 25_000 };
  assert.equal(sharesPending(p, LACE, now), true, '25 s in: its window is still up');
  assert.equal(sharesPending({ ...p, at: now - (APPROVAL_PATIENCE_MS - 1) }, LACE, now), true);
  assert.equal(sharesPending({ ...p, at: now - APPROVAL_PATIENCE_MS }, LACE, now), false, 'after 3 minutes it has been dropped: ask afresh');
  assert.equal(sharesPending(p, LACE, now, { fresh: true }), false, 'a fresh link after a restart always asks');
  assert.equal(sharesPending(null, LACE, now), false);
  assert.equal(sharesPending({ id: ONE_AM.id, at: now }, LACE, now), false, 'another wallet’s request is not this one’s');
});

test('1AM: as before (pass #24), shared under 20 s and asked again after', () => {
  const now = 1_000_000;
  assert.equal(ONE_AM_SHARE_MS, 20000);
  assert.equal(sharesPending({ id: ONE_AM.id, at: now - 19_999 }, ONE_AM, now), true);
  assert.equal(sharesPending({ id: ONE_AM.id, at: now - 20_000 }, ONE_AM, now), false);
});

// ---------- the connector's codes ----------

const apiError = (code, reason) => Object.assign(new Error(reason), { type: 'DAppConnectorAPIError', code, reason });

test('connector codes are found on the error, its cause, or in its words', () => {
  assert.equal(connectorCode(apiError('Rejected', 'Access to wallet api denied')), 'Rejected');
  assert.equal(connectorCode(new Error('x', { cause: apiError('PermissionRejected', 'blocked') })), 'PermissionRejected');
  assert.equal(connectorCode(new Error('Lace said: code InvalidRequest')), 'InvalidRequest');
  assert.equal(connectorCode(new Error('something else')), null);
  assert.equal(connectorCode({ code: 'NotACode' }), null);
});

test('each connector code gets its own words, and nothing says "didn’t answer"', () => {
  const said = (e) => explainTrouble(e, { wallet: 'Lace', during: 'connect' });
  const blocked = said(apiError('PermissionRejected', 'The dapp is blocked'));
  assert.equal(blocked.kind, 'blocked');
  assert.equal(blocked.retry, false, 'asking again gives the same answer');
  assert.match(blocked.todo, /Authorized DApps/);
  const no = said(apiError('Rejected', 'Access to wallet api denied'));
  assert.equal(no.kind, 'declined');
  assert.match(no.what, /declined, or its window was closed/);
  assert.equal(said(apiError('InternalError', 'Midnight wallet API is not available. The DApp connector functionality may be disabled.')).kind, 'connector-off');
  assert.equal(said(apiError('InternalError', 'No Midnight wallet available. Please create or restore a wallet first.')).kind, 'no-account');
  assert.equal(said(apiError('InternalError', 'Active network ID is unavailable')).kind, 'not-ready');
  assert.equal(said(apiError('InternalError', 'boom')).kind, 'wallet-error');
  assert.equal(said(apiError('InvalidRequest', 'Bad tx')).kind, 'invalid');
  // Lace's own network refusals (checkNetworkSupport) stay network words: set Lace to Preprod.
  assert.equal(said(apiError('InvalidRequest', 'Network ID mismatch')).kind, 'network');
  assert.equal(said(apiError('InvalidRequest', 'Unsupported network ID: preprod\nSupported networks are: undeployed')).kind, 'network');
  assert.equal(said(apiError('Disconnected', 'Wallet UI disconnected')).kind, 'lost');
  for (const e of [apiError('Rejected', 'x'), apiError('PermissionRejected', 'x'), apiError('InternalError', 'x'), apiError('InvalidRequest', 'x')]) {
    assert.doesNotMatch(JSON.stringify(said(e)), /didn’t answer|20 seconds/);
  }
});

// ---------- the prover in the wallet bundle ----------

const bundleDeps = existsSync(new URL('../wallet-app/node_modules/@midnight-ntwrk/midnight-js-http-client-proof-provider/package.json', import.meta.url));

test('the bundle’s prover: 1AM’s path asks the wallet and never its settings', { skip: !bundleDeps && 'wallet-app not installed' }, async () => {
  const { walletProver } = await import('../wallet-app/src/prover.js');
  const asked = [];
  const api = {
    getProvingProvider: async () => { asked.push('getProvingProvider'); return { check: async () => [], prove: async () => new Uint8Array() }; },
    getConfiguration: async () => { asked.push('getConfiguration'); return {}; },
  };
  const lines = [];
  const r = await walletProver({ api, zkConfigProvider: {}, walletName: '1AM', trace: (l) => lines.push(l) });
  assert.equal(r.path, 'wallet');
  assert.deepEqual(asked, ['getProvingProvider']);
  assert.equal(typeof r.provider.proveTx, 'function');
  assert.match(lines.join('\n'), /the wallet proves/);
});

test('the bundle’s prover: Lace without getProvingProvider proves over HTTP on the local server it names', { skip: !bundleDeps && 'wallet-app not installed' }, async () => {
  const { walletProver, provingText } = await import('../wallet-app/src/prover.js');
  const asked = [];
  const api = { getConfiguration: async () => { asked.push('getConfiguration'); return { networkId: 'preprod', proverServerUri: 'http://localhost:6300' }; } };
  const r = await walletProver({ api, zkConfigProvider: {}, walletName: 'Lace' });
  assert.deepEqual(asked, ['getConfiguration']);
  assert.equal(r.path, 'http');
  assert.equal(r.uri, 'http://localhost:6300');
  assert.equal(typeof r.provider.proveTx, 'function');
  assert.match(provingText('http', 'Lace', r.uri), /^Proving on this computer’s proof server \(localhost:6300\)/);
  assert.equal(provingText('wallet', 'Lace'), null);
});

test('the bundle’s prover: settings that fail mean the default local server; a remote one is refused before anything is sent', { skip: !bundleDeps && 'wallet-app not installed' }, async () => {
  const { walletProver } = await import('../wallet-app/src/prover.js');
  const failing = { getConfiguration: async () => { throw apiError('InternalError', 'Network configuration is unavailable'); } };
  assert.equal((await walletProver({ api: failing, zkConfigProvider: {}, walletName: 'Lace' })).uri, DEFAULT_PROVER);
  const remote = { getConfiguration: async () => ({ proverServerUri: 'https://prover.example.com' }) };
  await assert.rejects(walletProver({ api: remote, zkConfigProvider: {}, walletName: 'Lace' }), (e) => e.proverRefused && /player key/.test(e.message));
});

test('Rejected decides the headline even when Lace’s words say locked (11-12, Beo’s run); its words stay in the detail line', () => {
  const lace = apiError('Rejected', 'Wallet is locked. Please unlock the wallet first.');
  const at = (during) => explainTrouble(lace, { wallet: 'Lace', during });
  assert.equal(at('connect').title, 'Lace refused the request');
  assert.equal(at('connect').kind, 'rejected-locked');
  assert.match(at('connect').raw, /^Wallet is locked\. Please unlock the wallet first\.: code Rejected$/);
  assert.match(at('connect').todo, /asks Lace again every few seconds/);
  assert.match(at('approve the deposit').todo, /Then Try again\.$/);
  assert.equal(explainTrouble(apiError('Rejected', 'Access to wallet api denied'), { wallet: 'Lace' }).title, 'Lace refused the request');
  // No code (1AM's words): the old guess stays.
  assert.equal(explainTrouble(new Error('wallet locked'), { wallet: '1AM' }).kind, 'locked');
});

