// The Hall moved under /hall on 12-18: halfhand.app's root became the landing for every Halfhand game, and the Hall is one room in it.
//
// What moved: the human pages. Each old page address answers a GET or HEAD with a 301 to its /hall address, query kept.
// What did not move: the API, agent files (/agents/llms.txt, /agents/openapi.json), the wallet and cage pages (/wallet, /agents/owner,
// /recover), every asset (/css, /js, /art, /cards, /brand, /wallet-app, /og.jpg), and a record's or receipt's JSON
// (/records/<game>/<n>.json, /receipt/<n>.json, or the same address asked for with Accept: application/json).
//
// GET /hall was already the doorman's JSON before the move. It still is, for a program. A browser opening the address gets the page.

export const HALL = '/hall';

/** Old page address → new one. The Hall's own pages, and the .html spellings the asset server used to tidy up. */
const MOVED = new Map([
  ['/index.html', '/hall'],
  ['/hall.html', '/hall'],
  ['/start', '/hall/start'],
  ['/test', '/hall/start'],
  ['/test.html', '/hall/start'],
  ['/lobby', '/hall/lobby'],
  ['/lobby.html', '/hall/lobby'],
  ['/table', '/hall/table'],
  ['/table.html', '/hall/table'],
  ['/dice', '/hall/dice'],
  ['/dice.html', '/hall/dice'],
  ['/leaderboard', '/hall/leaderboard'],
  ['/leaderboard.html', '/hall/leaderboard'],
  ['/terms', '/hall/terms'],
  ['/terms.html', '/hall/terms'],
  ['/agents', '/hall/agents'],
  ['/agents.html', '/hall/agents'],
  ['/records.html', '/hall/records'],
]);

/** New page address → the file in the assets folder that serves it. */
const PAGES = new Map([
  ['/hall', '/hall'],
  ['/hall/start', '/test'],
  ['/hall/lobby', '/lobby'],
  ['/hall/table', '/table'],
  ['/hall/dice', '/dice'],
  ['/hall/leaderboard', '/leaderboard'],
  ['/hall/terms', '/terms'],
  ['/hall/agents', '/agents'],
]);

/** The Hall door's own query words. Root links that carry one of these were Hall links (/?play=sealed-hand), so they go to /hall. */
const DOOR_PARAMS = ['play', 'mode', 'player-id', 'anchor', 'art-debug'];

const moved = (to, search) => new Response(null, { status: 301, headers: { location: `${to}${search}`, 'cache-control': 'public, max-age=600' } });

/**
 * The 301 for an old page address, or null. Only GET and HEAD move: a POST to an old address keeps its old answer.
 * /records and /receipt pages are handled by their own routes (their JSON stays put); see recordPageMoved.
 */
export function oldPageRedirect(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const { pathname, search, searchParams } = new URL(request.url);
  if (pathname === '/') return DOOR_PARAMS.some((p) => searchParams.has(p)) ? moved(HALL, search) : null;
  if (pathname === '/hall/') return moved(HALL, search);
  const to = MOVED.get(pathname);
  return to ? moved(to, search) : null;
}

/** /records, /records/<game>/<n>, /receipt/<n> asked for as a page: the 301 to the same page under /hall. */
export function recordPageMoved(request) {
  const { pathname, search } = new URL(request.url);
  return moved(`${HALL}${pathname}`, search);
}

/** The asset file behind a /hall page address, or null when the address isn't a Hall page. */
export const hallPageFile = (pathname) => PAGES.get(pathname) ?? null;

// Link-preview fetchers that may not say they want HTML. They get the page at /hall, so a shared link shows its card.
const PREVIEW_BOTS = /\b(Twitterbot|facebookexternalhit|Facebot|Discordbot|Slackbot|Slack-ImgProxy|LinkedInBot|TelegramBot|WhatsApp|Applebot|redditbot|Mastodon|Bluesky|Embedly|SkypeUriPreview|vkShare|Pinterest)\b/i;

/**
 * Is this a person (or a preview card fetcher) opening /hall in a browser, rather than a program asking for the doorman's JSON?
 * A browser's own navigation says Sec-Fetch-Dest: document. Without that header, Accept naming text/html counts. A page's fetch('/hall')
 * sends Sec-Fetch-Dest: empty and Accept: *\/*, and an agent sends no Sec-Fetch-Dest and Accept: *\/* or application/json: both get JSON.
 */
export function wantsHallPage(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const dest = request.headers.get('sec-fetch-dest');
  if (dest) return dest === 'document';
  const accept = (request.headers.get('accept') ?? '').toLowerCase();
  if (accept.includes('text/html')) return true;
  if (accept.includes('application/json')) return false;
  return PREVIEW_BOTS.test(request.headers.get('user-agent') ?? '');
}

/** The answer at /hall varies with these, so no cache hands one kind of asker the other kind's answer. */
export function varyForHall(res) {
  const out = new Response(res.body, res);
  out.headers.append('vary', 'Accept, Sec-Fetch-Dest, User-Agent');
  return out;
}
