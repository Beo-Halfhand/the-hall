// Who proves a transaction, per wallet (11-12). One place for the cage and the dice proof.
//
// A wallet with getProvingProvider proves for the page: 1AM. That path is the call the page always made, unchanged.
// A wallet without it gets Midnight's own workaround (Midnight forum, "Lace wallet doesn't implement getProvingProvider"):
// the page asks getConfiguration() for proverServerUri and proves over HTTP there, or on localhost:6300 when the wallet names
// none. Only a prover on this computer (proverChoice in wallet-core.js): the proof's inputs carry the player key.

import { dappConnectorProofProvider } from '@midnight-ntwrk/midnight-js-dapp-connector-proof-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { proverChoice } from '../../public/js/wallet-core.js';

const PROVE_TIMEOUT_MS = 5 * 60 * 1000; // a big circuit on a laptop can take minutes; the wallet path has no timeout at all

/**
 * The inner proof provider for this wallet, and how it proves.
 * `fromWallet` wraps every call to the wallet (it keeps the wallet's own error). `trace` gets one line per step, for the console.
 * Returns { provider, path: 'wallet' | 'http', uri? }. Throws in plain words when this wallet can't prove for the page.
 */
export async function walletProver({ api, zkConfigProvider, walletName = 'Your wallet', fromWallet = (ask) => ask(), trace = () => {} }) {
  if (typeof api.getProvingProvider === 'function') {
    trace('prover: the wallet proves (getProvingProvider)');
    const provider = await fromWallet(() => dappConnectorProofProvider(api, zkConfigProvider, CostModel.initialCostModel()));
    return { provider, path: 'wallet' };
  }
  trace('prover: the wallet has no getProvingProvider; asking getConfiguration for its proof server');
  let config = null;
  try {
    config = await fromWallet(() => api.getConfiguration());
  } catch (e) {
    trace(`prover: getConfiguration failed (${e?.code ?? ''} ${e?.message ?? e}); using the default local proof server`);
  }
  const choice = proverChoice(api, config, walletName);
  if (choice.path === 'refuse') {
    trace(`prover: refused, the named proof server is not on this computer (${choice.uri})`);
    throw Object.assign(new Error(choice.why), { proverRefused: true });
  }
  trace(`prover: HTTP proof server ${choice.uri}${choice.named ? ' (named by the wallet)' : ' (the default; the wallet named none)'}`);
  return { provider: httpClientProofProvider(choice.uri, zkConfigProvider, { timeout: PROVE_TIMEOUT_MS }), path: 'http', uri: choice.uri };
}

/** What the page says while proving, by path. Starts with "Proving" so the waiting window marks the proving stage. */
export function provingText(path, walletName, uri) {
  if (path === 'http') {
    let host = uri;
    try { host = new URL(uri).host; } catch { /* as given */ }
    return `Proving on this computer’s proof server (${host}). This can take a few minutes.`;
  }
  return null; // the wallet path keeps its own words
}
