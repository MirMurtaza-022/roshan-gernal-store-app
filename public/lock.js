// App lock: a PIN, a recovery code and, if the phone has it, a fingerprint.
// It stops other people who use the phone. The records in the phone memory are not encrypted by the app.
import { waitLeft, weakPin } from './core.js';

const text = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
async function hash(secret, salt) {
  const key = await crypto.subtle.importKey('raw', text.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations: 100000 }, key, 256));
}
function newCode() {
  let s = '';
  while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(20))) if (b < 250 && s.length < 10) s += b % 10;
  return s;
}
class Stopped extends Error {}

// save(row, act, details) stores the lock (null: do not change it) and writes a history row if there is an act.
export function makeLock({ t, esc, icon, save, native }) {
  const box = document.querySelector('#lock');
  let row = null, locked = false, job = null, now = null, timer;

  // Shows one screen and waits for its answer.
  function screen(html, { cancel = false, finger = false } = {}) {
    clearInterval(timer);
    box.innerHTML = `<div class="lockbox">${html}${cancel ? `<button type="button" class="plain" data-lock="cancel">${esc(t('cancel'))}</button>` : ''}</div>`;
    if (!box.open) box.showModal();
    box.scrollTop = 0;
    return new Promise((ok, no) => {
      now = { cancel, finger, done: v => { now = null; clearInterval(timer); ok(v); }, stop: () => { now = null; clearInterval(timer); no(new Stopped()); } };
    });
  }
  const say = s => { const p = box.querySelector('.error'); if (p && p.textContent !== s) p.textContent = s; };
  // Steps of 5 seconds: a screen reader reads each change aloud.
  const waitText = ms => { const s = Math.ceil(ms / 5000) * 5; return t('pinWait', { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }); };
  function showWait() {
    clearInterval(timer);
    const show = () => { const left = row ? waitLeft(row, Date.now()) : 0; say(left ? waitText(left) : ''); if (!left) clearInterval(timer); return left; };
    if (show()) timer = setInterval(show, 1000);
  }

  // Four digits on large buttons. test() returns an error text, or nothing if the PIN is good.
  function pinScreen({ title, hint = '', error = '', cancel, forgot, finger, test }) {
    let pin = '', busy = false;
    const answer = screen(`<h1 class="brand"><img src="mark.webp" width="52" height="52" alt="">Khanta</h1><h2>${esc(title)}</h2>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
      <div class="dots" role="status"></div><p class="error" role="alert">${esc(error)}</p>
      <div class="keys" dir="ltr">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-lock="${n}">${n}</button>`).join('')}
      ${finger ? `<button type="button" class="plain" data-lock="finger" aria-label="${esc(t('finger'))}">${icon('M7 19c1-2 1-4 1-7a4 4 0 0 1 8 0c0 2 0 4-.5 6M12 12c0 4-.5 6-1.500 8M4.500 15c.5-1 .5-2 .5-3a7 7 0 0 1 12-5M19 11c.2 3 0 5-.5 7')}</button>` : '<span></span>'}<button type="button" data-lock="0">0</button><button type="button" class="plain" data-lock="erase" aria-label="${esc(t('pinErase'))}">${icon('M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6')}</button></div>
      ${forgot ? `<button type="button" class="plain" data-lock="forgot">${esc(t('pinForgot'))}</button>` : ''}`, { cancel, finger });
    const me = now, dots = () => { const d = box.querySelector('.dots'); d.setAttribute('aria-label', t('pinDone', { n: pin.length })); d.innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join(''); };
    me.press = async k => {
      if (busy) return;
      if (k === 'forgot') return me.done('forgot');
      if (k === 'finger') return native.askFinger(t('pinWrite'), t('cancel'));
      if (k === 'erase') { pin = pin.slice(0, -1); return dots(); }
      if (!/^\d$/.test(k)) return;
      if (!pin) { clearInterval(timer); say(''); }
      pin += k; dots();
      if (pin.length < 4) return;
      busy = true;
      const bad = await test(pin);
      busy = false;
      if (now !== me) return;
      if (!bad) return me.done(pin);
      pin = ''; dots(); say(bad);
      if (forgot && waitLeft(row, Date.now())) showWait();
    };
    dots();
    if (forgot && !error) showWait();
    if (finger) native.askFinger(t('pinWrite'), t('cancel'));
    return answer;
  }

  // The lock must also open when the phone has no free space, so an error while it stores the count is not important.
  const count = async (act, details) => { try { await save(row, act, details); } catch (e) { console.error(e); } };
  async function check(secret, kind) {
    const time = Date.now();
    if (row.at > time) row = { ...row, at: time }; // The clock of the phone went back.
    const left = waitLeft(row, time);
    if (left) return waitText(left);
    // Count the try first, so that closing the app cannot hide it.
    row = { ...row, wrong: row.wrong + 1, at: time };
    await count();
    if (await hash(secret, row.salt) === row[kind]) { row = { ...row, wrong: 0 }; await count(); return ''; }
    if (row.wrong >= 5) await count('pinWrong', { n: row.wrong });
    const wait = waitLeft(row, Date.now());
    return wait ? waitText(wait) : t(kind === 'pin' ? 'ePin' : 'eCode');
  }

  async function choosePin(cancel) {
    for (let error = ''; ;) {
      const first = await pinScreen({ title: t('pinNew'), hint: t('pinNewHint'), error, cancel, test: async p => weakPin(p) ? t('ePinWeak') : '' });
      if (!first) return null;
      const second = await pinScreen({ title: t('pinAgain'), cancel: true, test: async () => '' });
      if (second === first) return first;
      error = second ? t('ePinSame') : '';
    }
  }
  async function create(cancel, act) {
    const pin = await choosePin(cancel);
    if (!pin) return false;
    const code = newCode(), salt = crypto.randomUUID();
    const next = { id: 'lock', salt, pin: await hash(pin, salt), code: await hash(code, salt), finger: false, wrong: 0, at: 0 };
    const written = await screen(`<h2>${esc(t('codeTitle'))}</h2><p class="code" dir="ltr">${code.replace(/^(...)(...)/, '$1 $2 ')}</p><p>${esc(t('codeHint'))}</p><button type="button" class="primary" data-lock="ok">${esc(t('codeDone'))}</button>`, { cancel });
    if (!written) return false;
    await save(next, act);
    row = next;
    return true;
  }
  async function recover() {
    const answer = screen(`<h2>${esc(t('codeWrite'))}</h2><p class="hint">${esc(t('codeWriteHint'))}</p><form><input name="code" inputmode="numeric" autocomplete="off" dir="ltr" maxlength="14" aria-label="${esc(t('codeWrite'))}"><p class="error" role="alert"></p><button class="primary">${esc(t('open'))}</button></form>`, { cancel: true });
    const me = now, form = box.querySelector('form');
    let busy = false;
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (busy) return;
      busy = true;
      const bad = await check(form.elements.code.value.replace(/\D/g, ''), 'code');
      busy = false;
      if (now !== me) return;
      if (bad) say(bad); else me.done(true);
    };
    showWait();
    return await answer ? create(false, 'pinCode') : false;
  }
  // The real user: PIN, fingerprint or recovery code.
  async function prove(title, cancel, noFinger) {
    for (;;) {
      const r = await pinScreen({ title, cancel, forgot: true, finger: !noFinger && row.finger && native?.fingerReady?.(), test: p => check(p, 'pin') });
      if (r === 'forgot') { if (await recover()) return true; } else return Boolean(r);
    }
  }
  // One task at a time. Returns false if the user cancelled, or was away too long.
  async function run(task) {
    if (job) return false;
    job = task().catch(e => { if (e instanceof Stopped) return false; throw e; }).finally(() => { job = null; if (box.open) box.close(); });
    return job;
  }

  box.addEventListener('click', ev => {
    const k = ev.target.closest('[data-lock]')?.dataset.lock;
    if (!k || !now) return;
    if (k === 'cancel') now.done(null); else if (k === 'ok') now.done(true); else now.press?.(k);
  });
  addEventListener('keydown', ev => {
    if (!box.open || !now) return;
    if (ev.key === 'Escape') { ev.preventDefault(); if (now.cancel) now.done(null); }
    else if (now.press && /^\d$/.test(ev.key)) { ev.preventDefault(); now.press(ev.key); }
    else if (now.press && ev.key === 'Backspace') { ev.preventDefault(); now.press('erase'); }
  });
  // The browser must not close this screen by itself.
  box.addEventListener('cancel', ev => ev.preventDefault());
  box.addEventListener('close', () => { if (job && now && !box.open) box.showModal(); });

  let fingerAnswer = null;
  // Called by the Android app.
  window.appFinger = ok => { if (fingerAnswer) fingerAnswer(ok); else if (ok && now?.finger) now.done(true); };

  return {
    load(saved) { row = saved && !saved.off ? saved : null; native?.hidePreview?.(Boolean(row)); },
    get on() { return Boolean(row); },
    get locked() { return locked; },
    get finger() { return Boolean(row?.finger); },
    get open() { return box.open; },
    // The Android back button. Returns false if this screen must stay.
    back() { if (!now?.cancel) return false; now.done(null); return true; },
    // Returns true after the user opened it, and false if there was no need to ask.
    async lock() {
      if (!row || locked) return false;
      locked = true;
      if (job) { now?.stop(); await job.catch(() => {}); }
      while (!await run(() => prove(t('pinWrite'), false)));
      locked = false;
      return true;
    },
    // Before a dangerous action. Without a PIN the answer is always yes.
    async confirm(noFinger = false) { return !row || run(() => prove(t('pinWrite'), true, noFinger)); },
    create: () => run(() => create(true, 'pinOn')),
    change: () => run(async () => {
      if (!await prove(t('pinWrite'), true, true)) return false;
      const pin = await choosePin(true);
      if (!pin) return false;
      const next = { ...row, pin: await hash(pin, row.salt) };
      await save(next, 'pinChange'); row = next;
      return true;
    }),
    remove: () => run(async () => {
      if (!await prove(t('pinWrite'), true, true)) return false;
      await save({ id: 'lock', off: true }, 'pinOff'); row = null;
      return true;
    }),
    setFinger: on => run(async () => {
      if (!await prove(t('pinWrite'), true, true)) return false;
      if (on) {
        const good = await new Promise(ok => { fingerAnswer = ok; native.askFinger(t('finger'), t('cancel')); }).finally(() => { fingerAnswer = null; });
        if (!good) return false;
      }
      const next = { ...row, finger: on };
      await save(next, on ? 'fingerOn' : 'fingerOff'); row = next;
      return true;
    }),
  };
}
