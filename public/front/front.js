// halfhand.app's landing (12-18): one game fills the screen, every name along the bottom, arrows and keys to change.
// Sound: each picture has its own quiet loop. It is off until the visitor turns it on (the speaker top right, or Settings), and the
// choice is kept in this browser. A browser lets sound start only after a tap, so a kept "on" starts at the first tap or key.

import { mountSupport } from '/js/support.js';

const IDS = ['voss', 'hall', 'night-watch', 'night-flow', 'shieldwall', 'city-book'];
const SOUND_KEY = 'hh-app-sound'; // 'on' | 'off'
const VOLUME_KEY = 'hh-app-volume'; // 0..100
const CLIPS_KEY = 'hh-app-clips'; // 'on' | 'off'
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off: the choice lasts this visit */ } },
};

mountSupport($('support'));

// ---------- copy buttons
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b || b.closest('#support')) return; // support.js has its own
  const was = b.dataset.was || (b.dataset.was = b.textContent);
  const say = (t) => { b.textContent = t; setTimeout(() => { b.textContent = was; }, 1800); };
  try { navigator.clipboard.writeText(b.dataset.copy).then(() => say('Copied'), () => say(b.dataset.copy)); } catch { say(b.dataset.copy); }
});

// ---------- which game is on screen
const scenes = [...document.querySelectorAll('.st')];
const tabs = [...document.querySelectorAll('.bar a')];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clipsBox = $('mv');
clipsBox.checked = store.get(CLIPS_KEY) ? store.get(CLIPS_KEY) === 'on' : !still.matches;
let cur = 0;

const clips = () => scenes.forEach((s, i) => {
  const v = s.querySelector('video');
  if (!v) return;
  if (i === cur && clipsBox.checked && !document.hidden) v.play().catch(() => {});
  else v.pause();
});

function show(i, focus) {
  cur = (i + IDS.length) % IDS.length;
  scenes.forEach((s, k) => s.classList.toggle('on', k === cur));
  tabs.forEach((a, k) => (k === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  clips();
  sound.follow();
  if (focus) tabs[cur].focus({ preventScroll: true });
}

tabs.forEach((a, k) => a.addEventListener('click', (e) => {
  e.preventDefault();
  show(k);
  try { history.replaceState(null, '', a.getAttribute('href')); } catch { /* fine */ }
  if (innerWidth <= 900) $('tv').scrollIntoView();
}));
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => show(cur + Number(b.dataset.go))));
addEventListener('keydown', (e) => {
  if ($('big').open || e.target.closest('input, textarea, select, summary, details[open]') || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'ArrowRight') show(cur + 1, e.target.closest('.bar'));
  if (e.key === 'ArrowLeft') show(cur - 1, e.target.closest('.bar'));
});
const fromHash = () => { const i = IDS.indexOf(location.hash.slice(1)); if (i >= 0) show(i); };
addEventListener('hashchange', fromHash);
clipsBox.addEventListener('change', () => { store.set(CLIPS_KEY, clipsBox.checked ? 'on' : 'off'); clips(); });
still.addEventListener('change', () => { if (!store.get(CLIPS_KEY)) { clipsBox.checked = !still.matches; clips(); } });

// ---------- the clip, bigger
const big = $('big');
const bigView = $('bigv');
document.querySelectorAll('[data-big]').forEach((b) => b.addEventListener('click', () => {
  const m = b.querySelector('video,img').cloneNode();
  const isVideo = m.tagName === 'VIDEO';
  if (isVideo) { m.controls = true; m.muted = true; m.preload = 'auto'; } else m.alt = 'The City Book’s live map of Midnight City';
  bigView.replaceChildren(m);
  $('bigt').textContent = b.closest('.st').getAttribute('aria-label');
  big.showModal();
  if (isVideo && clipsBox.checked) m.play().catch(() => {});
}));
big.addEventListener('click', (e) => { if (e.target === big || e.target.closest('button')) big.close(); });
big.addEventListener('close', () => bigView.replaceChildren());

// ---------- sound
const sound = (() => {
  const button = $('snd');
  const box = $('snd-on');
  const slider = $('vol');
  let on = store.get(SOUND_KEY) === 'on';
  let ctx = null;
  let master = null;
  let playing = null; // { name, src, gain }
  let wanted = null; // the loop that should be playing
  let failed = false;
  const buffers = new Map();
  const level = () => (Number(slider.value) / 100) ** 2 * 0.9; // a gentle curve: the slider's middle is quiet

  const vol = Number(store.get(VOLUME_KEY));
  if (Number.isFinite(vol) && store.get(VOLUME_KEY) !== null && vol >= 0 && vol <= 100) slider.value = String(vol);

  function paint() {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', failed ? 'Sound could not load here. Try again' : on ? 'Sound is on. Turn it off' : 'Sound is off. Turn it on');
    button.title = failed ? 'Sound could not load in this browser' : on ? 'Sound: on' : 'Sound: off';
    box.checked = on;
    slider.closest('label').setAttribute('aria-disabled', String(!on));
  }

  function context() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = level();
    master.connect(ctx.destination);
    return ctx;
  }

  const load = (name) => {
    if (!buffers.has(name)) {
      buffers.set(name, fetch(`/front/sound/${name}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then((bytes) => new Promise((resolve, reject) => ctx.decodeAudioData(bytes, resolve, reject)))
        .catch((err) => { buffers.delete(name); throw err; }));
    }
    return buffers.get(name);
  };

  function fadeOut(p, seconds = 0.8) {
    if (!p?.src) return;
    const t = ctx.currentTime;
    p.gain.gain.cancelScheduledValues(t);
    p.gain.gain.setValueAtTime(p.gain.gain.value, t);
    p.gain.gain.linearRampToValueAtTime(0, t + seconds);
    try { p.src.stop(t + seconds + 0.05); } catch { /* already stopped */ }
  }

  async function follow() {
    wanted = on && !document.hidden ? scenes[cur].dataset.sound : null;
    if (!ctx) return; // nothing has played yet: the first tap starts it
    if (playing?.name === wanted) return;
    fadeOut(playing);
    playing = null;
    if (!wanted) return;
    const name = wanted;
    let buf;
    try { buf = await load(name); } catch { failed = true; paint(); return; }
    if (wanted !== name || playing) return; // the visitor moved on, or another call got there first
    failed = false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    src.connect(gain).connect(master);
    src.start();
    playing = { name, src, gain };
    paint();
  }

  /** Called inside a tap or key press, so the browser lets the sound start. */
  function wake() {
    if (!on) return;
    if (!context()) { failed = true; paint(); return; }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    follow();
  }

  function set(next) {
    on = next;
    store.set(SOUND_KEY, on ? 'on' : 'off');
    paint();
    if (on) wake();
    else follow();
  }

  button.addEventListener('click', () => set(!on));
  box.addEventListener('change', () => set(box.checked));
  slider.addEventListener('input', () => {
    store.set(VOLUME_KEY, slider.value);
    if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05);
  });
  // A kept "on" from an earlier visit starts at the first tap or key anywhere on the page.
  const first = () => { wake(); removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); };
  if (on) { addEventListener('pointerdown', first, true); addEventListener('keydown', first, true); }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (on) ctx.resume().catch(() => {});
    follow();
  });
  paint();
  return { follow };
})();

document.addEventListener('visibilitychange', clips);
fromHash();
clips();
