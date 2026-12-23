// Is the dice proof's house side up? (11-12) dice-house polls GET /judge/dice-proof every few seconds and says whether wallet a is synced
// (?health=synced|behind). The Directory keeps when it last asked. A proof table only plays if dice-house posts the house's side on chain,
// so when it has gone quiet or says it's behind, a new proof table is refused with a plain reason instead of opening dead, and GET /hall
// says "offline" for agents and page checks to read.
import { directoryStub } from './directory.js';
import { houseVerdict } from './dice-house-rule.js';


const toDirectory = (env, path, body) => directoryStub(env).fetch(new Request(`https://directory${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {}));

/** Called on dice-house's poll. health is 'synced', 'behind', or null from a dice-house that doesn't say. */
export const noteHouse = (env, health) => toDirectory(env, '/house/seen', { health: health === 'synced' || health === 'behind' ? health : null });

/** { on, house: 'online' | 'offline', why, seenSecs } for a Worker with the dice proof on; null with it off. */
export async function diceProofStatus(env, now = Date.now()) {
  if (env.DICE_PROOF !== 'on' || !env.DICE_HOUSE_TOKEN) return null;
  let seen = null;
  try { seen = await (await toDirectory(env, '/house/status')).json(); } catch { /* unknown is offline */ }
  return houseVerdict(seen, now);
}

