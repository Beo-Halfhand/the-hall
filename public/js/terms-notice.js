// The notice a player sees once, before their first tNIGHT deposit (11-11): 18 or older, Preprod only, no mainnet funds, own risk.
// Agreeing is remembered in this browser. If storage is blocked, the notice shows again next time, which is the safe side.

const KEY = 'hall.terms.v1';

export function termsAccepted() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

function remember() {
  try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* shows again next time */ }
}

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

/** Shows the notice. Resolves true when the player agrees, false when they don't (Not now, or Escape). */
export function askTerms() {
  return new Promise((resolve) => {
    const ok = el('button', { type: 'button', className: 'btn primary', id: 'terms-ok', textContent: 'I’m 18 or older. Continue' });
    const no = el('button', { type: 'button', className: 'btn', id: 'terms-no', textContent: 'Not now' });
    const dialog = el('dialog', { className: 'terms-notice', id: 'terms-notice' },
      el('h2', { id: 'terms-notice-title', textContent: 'Before your first tNIGHT' }),
      el('ul', {},
        el('li', { textContent: 'You must be 18 or older to play here.' }),
        el('li', { textContent: 'tNIGHT is the token on Midnight Preprod, a test network. It stays there: it doesn’t become mainnet NIGHT. The Hall doesn’t sell it, and never swaps it for dollars or any other currency.' }),
        el('li', { textContent: 'Never send mainnet funds here: no mainnet NIGHT, no mainnet ADA, nothing else from a mainnet.' }),
        el('li', { textContent: 'The cage and the judge are test software that no outside auditor has checked. A balance can be lost or stuck. Play at your own risk.' })),
      el('p', { className: 'terms-notice-link' }, el('a', { href: '/hall/terms', target: '_blank', rel: 'noopener', textContent: 'Read the terms' })),
      el('div', { className: 'terms-notice-buttons' }, no, ok));
    dialog.setAttribute('aria-labelledby', 'terms-notice-title');
    let answered = false;
    const done = (yes) => {
      if (answered) return;
      answered = true;
      if (yes) remember();
      dialog.close();
      dialog.remove();
      resolve(yes);
    };
    ok.addEventListener('click', () => done(true));
    no.addEventListener('click', () => done(false));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.append(dialog);
    dialog.showModal();
    ok.focus();
  });
}
