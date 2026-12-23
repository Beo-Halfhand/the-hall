// The rule behind "dice proof offline" (see dice-house-status.js), on its own: no Worker imports, so it tests under plain node.

export const HOUSE_QUIET_MS = 90_000; // dice-house asks every 3 s; launchd restarts it within a minute

/** The rule, on its own so it can be tested without a clock. */
export function houseVerdict(seen, now) {
  if (!seen?.at) return { on: true, house: 'offline', why: 'the house side has not checked in', seenSecs: null };
  const seenSecs = Math.round((now - seen.at) / 1000);
  if (now - seen.at > HOUSE_QUIET_MS) return { on: true, house: 'offline', why: 'the house side has gone quiet', seenSecs };
  if (seen.health === 'behind') return { on: true, house: 'offline', why: 'the house wallet is catching up with the chain', seenSecs };
  return { on: true, house: 'online', why: null, seenSecs };
}
