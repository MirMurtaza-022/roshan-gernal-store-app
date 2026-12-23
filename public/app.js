import * as c from './core.js';
import { loadAll, save, onOtherTab } from './store.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const top = $('#top'), view = $('#view'), dialog = $('#dialog'), toast = $('#toast');
const native = window.Android; // Present only inside the Android app.
const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
const defaults = { id: 'main', shop: 'Roshan Gernal Store', currency: 'Rs', countryCode: '92', language: 'roman', updatedAt: 0 };
let people = [], entries = [], settings = defaults, query = '', toastTimer;

async function reload() {
  const d = await loadAll();
  people = d.people; entries = d.entries; settings = { ...defaults, ...d.settings[0] };
  const bal = balances();
  native?.setOwing(livePeople().filter(p => (bal.get(p.id) ?? 0) > 0).length);
}
async function commit(rows) {
  await save(rows);
  await reload();
  render();
}
const money = n => c.formatMoney(n, settings.currency);
const livePeople = () => people.filter(p => !p.deleted);
const entriesOf = id => entries.filter(e => e.personId === id && !e.deleted);
const person = id => people.find(p => p.id === id && !p.deleted);
const balances = () => {
  const m = new Map();
  for (const e of entries) if (!e.deleted) m.set(e.personId, (m.get(e.personId) ?? 0) + (e.type === 'gave' ? e.amount : -e.amount));
  return m;
};
const niceDate = s => new Date(s + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const messageFor = (p, bal) => c.buildMessage(c.templates[settings.language] ?? c.templates.roman, { name: p.name, shop: settings.shop || { english: 'our shop', urdu: 'ہماری دکان' }[settings.language] || 'hamari dukan', amount: money(bal) });
const wasReminded = (p, w) => Boolean(p.remindedOn && p.remindedOn >= w.since);

function say(text, undo) {
  clearTimeout(toastTimer);
  toast.textContent = text;
  if (undo) {
    const b = Object.assign(document.createElement('button'), { className: 'plain', textContent: 'Undo' });
    b.onclick = () => { toast.textContent = ''; run(undo); };
    toast.append(b);
  }
  toastTimer = setTimeout(() => { toast.textContent = ''; }, undo ? 7000 : 3500);
}
async function run(fn) {
  try { await fn(); } catch (err) { console.error(err); say('Not saved. Please try again.'); }
}

const net = () => `<span class="net">${navigator.onLine ? 'Online' : 'Offline, still saving'}</span>`;

function balanceLabel(b) {
  if (b > 0) return `<span class="amt gave">${esc(money(b))}<small>must pay you</small></span>`;
  if (b < 0) return `<span class="amt got">${esc(money(b))}<small>you must pay</small></span>`;
  return '<span class="amt">Clear</span>';
}

function peopleList() {
  const bal = balances(), q = query.trim().toLowerCase();
  const found = livePeople().filter(p => (p.name + ' ' + p.phone).toLowerCase().includes(q))
    .sort((a, b) => (bal.get(b.id) ?? 0) - (bal.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  if (!found.length) return `<p class="empty">${q ? 'No person has that name or number.' : 'Your khata is empty.<br>Tap “Add person” to start.'}</p>`;
  return `<ul class="list">${found.map(p => `<li><a class="row" href="#/p/${encodeURIComponent(p.id)}"><span><b>${esc(p.name)}</b><small>${esc(p.phone || 'No phone number')}</small></span>${balanceLabel(bal.get(p.id) ?? 0)}</a></li>`).join('')}</ul>`;
}

function home() {
  const bal = balances(), live = livePeople().map(p => bal.get(p.id) ?? 0), w = c.reminderWindow(new Date());
  const waiting = w.due ? livePeople().filter(p => (bal.get(p.id) ?? 0) > 0 && !wasReminded(p, w)).length : 0;
  top.innerHTML = `<div class="bar"><h1>${esc(settings.shop || 'Roshan Gernal Store')}</h1>${net()}</div>
    <div class="totals"><div><span>You will get</span><strong>${esc(money(live.reduce((s, b) => s + Math.max(b, 0), 0)))}</strong></div>
    <div><span>You must pay</span><strong>${esc(money(live.reduce((s, b) => s + Math.max(-b, 0), 0)))}</strong></div></div>`;
  view.innerHTML = `${waiting ? `<a class="notice" href="#/remind">Month end: ${waiting} ${waiting === 1 ? 'person needs' : 'people need'} a reminder. Tap to send.</a>` : ''}
    <div class="tools"><input id="search" type="search" placeholder="Find name or number" aria-label="Find name or number" value="${esc(query)}"><button class="primary" data-act="add-person">Add person</button></div>
    <div id="people">${peopleList()}</div>`;
}

function personPage(p) {
  const list = entriesOf(p.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), b = c.balanceOf(list);
  top.innerHTML = `<div class="bar"><a href="#/">Back</a><button class="plain" data-act="edit-person">Edit person</button></div>
    <h1>${esc(p.name)}</h1><div class="big"><span>${b > 0 ? 'Must pay you' : b < 0 ? 'You must pay' : 'Nothing to pay'}</span><strong>${esc(money(b))}</strong></div>`;
  view.innerHTML = `<div class="pair"><button class="gave-btn" data-act="gave">I gave</button><button class="got-btn" data-act="got">I got</button></div>
    ${b > 0 ? `<button class="wide" data-act="remind" data-id="${esc(p.id)}">Remind on WhatsApp</button>` : ''}
    ${list.length ? `<ul class="list">${list.map(e => `<li><button class="row" data-act="edit-entry" data-id="${esc(e.id)}"><span><b>${esc(e.note || (e.type === 'gave' ? 'Goods or money given' : 'Payment'))}</b><small>${esc(niceDate(e.date))}</small></span><span class="amt ${e.type}">${esc(money(e.amount))}<small>${e.type === 'gave' ? 'I gave' : 'I got'}</small></span></button></li>`).join('')}</ul>`
      : '<p class="empty">No records yet.<br>Tap “I gave” when they take something.<br>Tap “I got” when they pay.</p>'}`;
}

function remindPage() {
  const w = c.reminderWindow(new Date()), bal = balances();
  const owing = livePeople().filter(p => (bal.get(p.id) ?? 0) > 0).sort((a, b) => wasReminded(a, w) - wasReminded(b, w) || bal.get(b.id) - bal.get(a.id));
  top.innerHTML = `<div class="bar"><h1>Reminders</h1>${net()}</div><div class="big"><span>${w.due ? 'Month-end reminders are due now' : `Next month end: ${esc(niceDate(w.next))}`}</span><strong>${owing.length} ${owing.length === 1 ? 'person' : 'people'}</strong></div>`;
  view.innerHTML = owing.length ? `<div class="card"><h2>Message</h2><p class="preview" dir="auto">${esc(messageFor(owing[0], bal.get(owing[0].id)))}</p>
      <span class="hint">Each person gets their own name and amount. WhatsApp opens with the message ready. You tap send.</span></div>
    <ul class="list">${owing.map(p => `<li class="row"><span><b>${esc(p.name)}</b><small>${esc(money(bal.get(p.id)))}${wasReminded(p, w) ? ' · WhatsApp opened' : ''}</small></span><button class="${wasReminded(p, w) ? '' : 'primary'}" data-act="remind" data-id="${esc(p.id)}">${!c.normalizePhone(p.phone, settings.countryCode) ? 'Add number' : wasReminded(p, w) ? 'Send again' : 'Send'}</button></li>`).join('')}</ul>`
    : '<p class="empty">No one owes you money.</p>';
}

function settingsPage() {
  top.innerHTML = `<div class="bar"><h1>Settings</h1>${net()}</div>`;
  const opt = (v, t) => `<option value="${v}" ${settings.language === v ? 'selected' : ''}>${t}</option>`;
  view.innerHTML = `<form class="card" id="settings-form">
    <label>Shop name<input name="shop" maxlength="60" value="${esc(settings.shop)}"><small>Customers see this name in the reminder.</small></label>
    <label>Reminder language<select name="language">${opt('roman', 'Roman Urdu')}${opt('urdu', 'اردو')}${opt('english', 'English')}</select></label>
    <label>Currency<input name="currency" maxlength="6" required value="${esc(settings.currency)}"></label>
    <label>Country code<input name="countryCode" inputmode="numeric" pattern="[1-9][0-9]{0,2}" required value="${esc(settings.countryCode)}"><small>92 is Pakistan.</small></label>
    <button class="primary">Save settings</button></form>
    <div class="card"><h2>Backup</h2><p class="hint">Your records are only on this device. Save a backup file often and keep it in a safe place.</p>
    <div class="pair"><button data-act="export">Save backup</button><button data-act="import">Restore backup</button></div><input type="file" id="file" accept=".json,application/json" hidden></div>`;
}

function render() {
  const [, page, id] = location.hash.split('/');
  let p;
  try { p = page === 'p' && person(decodeURIComponent(id ?? '')); } catch { p = null; }
  if (p) personPage(p); else if (page === 'remind') remindPage(); else if (page === 'settings') settingsPage(); else home();
  const active = page === 'remind' ? '#/remind' : page === 'settings' ? '#/settings' : '#/';
  document.querySelectorAll('#tabs a').forEach(a => a.getAttribute('href') === active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}

// Opens a form. onSave returns an error text, or nothing when all is saved.
function openForm(html, onSave) {
  dialog.innerHTML = `<form novalidate>${html}<p class="error" role="alert"></p><div class="pair"><button type="button" data-act="close">Cancel</button><button class="primary">Save</button></div></form>`;
  const form = dialog.querySelector('form');
  let busy = false;
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const error = await onSave(Object.fromEntries(new FormData(form)));
      if (error) form.querySelector('.error').textContent = error; else dialog.close();
    } catch (err) { console.error(err); form.querySelector('.error').textContent = 'Not saved. Please try again.'; }
    busy = false;
  };
  dialog.showModal();
}

function personForm(p) {
  openForm(`<h2>${p ? 'Edit person' : 'Add person'}</h2>
    <label>Name<input name="name" maxlength="80" autocomplete="off" autofocus value="${esc(p?.name)}"></label>
    <label>WhatsApp number<input name="phone" type="tel" autocomplete="off" placeholder="0300 1234567" value="${esc(p?.phone)}"><small>Needed for reminders. You can add it later.</small></label>
    ${p ? '<button type="button" class="plain danger" data-act="delete-person">Delete person</button>' : '<label>They already owe you<input name="opening" inputmode="decimal" autocomplete="off" placeholder="0"><small>Leave empty if they owe nothing.</small></label>'}`, async f => {
    const name = f.name.trim(), phone = f.phone.trim(), now = Date.now();
    if (!name) return 'Write a name.';
    if (phone && !c.normalizePhone(phone, settings.countryCode)) return 'Check the phone number.';
    const opening = f.opening?.trim() && !/^0+$/.test(f.opening.trim()) ? c.parseAmount(f.opening) : 0;
    if (opening === null) return 'Check the amount.';
    const row = { ...(p ?? { id: crypto.randomUUID(), createdAt: now }), name, phone, updatedAt: now };
    await commit({ people: [row], entries: opening ? [{ id: crypto.randomUUID(), personId: row.id, type: 'gave', amount: opening, note: 'Old balance', date: c.isoDate(new Date()), createdAt: now, updatedAt: now }] : [] });
    if (!p) location.hash = `#/p/${row.id}`;
  });
}

function entryForm(personId, type, e) {
  openForm(`<h2 class="${type}">${type === 'gave' ? 'I gave' : 'I got'}: ${esc(person(personId).name)}</h2>
    <label>Amount<input class="amount-input" name="amount" inputmode="decimal" autocomplete="off" autofocus placeholder="0" value="${e ? e.amount / 100 : ''}"></label>
    <label>Note<input name="note" maxlength="120" autocomplete="off" placeholder="${type === 'gave' ? 'Rice, sugar…' : 'Cash, bank…'}" value="${esc(e?.note)}"></label>
    <label>Date<input name="date" type="date" value="${esc(e?.date ?? c.isoDate(new Date()))}"></label>
    ${e ? `<button type="button" class="plain danger" data-act="delete-entry" data-id="${esc(e.id)}">Delete record</button>` : ''}`, async f => {
    const amount = c.parseAmount(f.amount), now = Date.now();
    if (!amount) return 'Write an amount, for example 500.';
    if (!f.date) return 'Choose a date.';
    await commit({ entries: [{ ...(e ?? { id: crypto.randomUUID(), personId, type, createdAt: now }), amount, note: f.note.trim(), date: f.date, updatedAt: now }] });
    say('Saved');
  });
}

async function remind(id) {
  const p = person(id), phone = c.normalizePhone(p.phone, settings.countryCode);
  if (!phone) return personForm(p);
  const text = messageFor(p, c.balanceOf(entriesOf(id)));
  const url = c.whatsappLink(phone, text, { mobile, online: navigator.onLine });
  // Open first: browsers block windows that open after a wait.
  if (native) { if (!native.openWhatsApp(phone, text)) return say('WhatsApp is not on this phone.'); }
  else if (url.startsWith('whatsapp:')) location.href = url; else window.open(url, '_blank', 'noopener');
  await commit({ people: [{ ...p, remindedOn: c.isoDate(new Date()), updatedAt: Date.now() }] });
}

function exportBackup() {
  const text = JSON.stringify({ app: 'roshan-gernal-store', version: 1, people, entries, settings }), name = `roshan-gernal-store-${c.isoDate(new Date())}.json`;
  if (native) return native.saveBackup(name, text);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say('Backup file made');
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* handled below */ }
  if (!c.validBackup(data)) return say('This is not a Roshan Gernal Store backup file.');
  // Merge: the newest copy of each record stays, so a restore never erases newer work.
  const newer = (incoming, mine) => { const m = new Map(mine.map(r => [r.id, r.updatedAt])); return incoming.filter(r => r.updatedAt > (m.get(r.id) ?? -1)); };
  const rows = { people: newer(data.people, people), entries: newer(data.entries, entries) };
  const s = data.settings;
  if (s && s.updatedAt > settings.updatedAt && ['shop', 'currency', 'countryCode', 'language'].every(k => typeof s[k] === 'string')) rows.settings = [{ ...s, id: 'main' }];
  await commit(rows);
  say(`Restored ${rows.people.length} people and ${rows.entries.length} records`);
}

const actions = {
  'add-person': () => personForm(),
  'edit-person': () => personForm(currentPerson()),
  gave: () => entryForm(currentPerson().id, 'gave'),
  got: () => entryForm(currentPerson().id, 'got'),
  'edit-entry': id => { const e = entries.find(x => x.id === id); entryForm(e.personId, e.type, e); },
  'delete-entry': async id => {
    const e = entries.find(x => x.id === id);
    await commit({ entries: [{ ...e, deleted: true, updatedAt: Date.now() }] });
    dialog.close();
    say('Record deleted', () => commit({ entries: [{ ...e, updatedAt: Date.now() }] }));
  },
  'delete-person': async () => {
    const p = currentPerson() ?? person(dialog.dataset.person);
    await commit({ people: [{ ...p, deleted: true, updatedAt: Date.now() }] });
    dialog.close();
    location.hash = '#/';
    say(`${p.name} deleted`, () => commit({ people: [{ ...p, updatedAt: Date.now() }] }));
  },
  remind, close: () => dialog.close(), export: exportBackup, import: () => $('#file').click(),
};
function currentPerson() {
  const [, page, id] = location.hash.split('/');
  return page === 'p' ? person(decodeURIComponent(id)) : undefined;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'remind') dialog.dataset.person = b.dataset.id;
  run(() => actions[b.dataset.act](b.dataset.id));
});
document.addEventListener('input', ev => {
  if (ev.target.id === 'search') { query = ev.target.value; $('#people').innerHTML = peopleList(); }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'file' && ev.target.files[0]) { const f = ev.target.files[0]; ev.target.value = ''; run(() => importBackup(f)); }
});
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'settings-form') return;
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  run(async () => {
    await commit({ settings: [{ id: 'main', shop: f.shop.trim(), language: f.language, currency: f.currency.trim() || 'Rs', countryCode: f.countryCode, updatedAt: Date.now() }] });
    say('Settings saved');
  });
});
addEventListener('hashchange', () => { if (dialog.open) dialog.close(); render(); scrollTo(0, 0); });
const showNet = () => { const n = $('.net'); if (n) n.outerHTML = net(); };
addEventListener('online', showNet);
addEventListener('offline', showNet);
// Refresh when the app comes back: the date can be different now. Keep typed text on Settings.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !location.hash.startsWith('#/settings')) render(); });
onOtherTab(() => run(async () => { await reload(); if (!location.hash.startsWith('#/settings')) render(); }));

// Called by the Android app.
window.appBack = () => {
  if (dialog.open) { dialog.close(); return true; }
  if (location.hash && location.hash !== '#/') { location.hash = '#/'; return true; }
  return false;
};
window.appSaved = ok => say(ok ? 'Backup saved' : 'Backup not saved. Please try again.');

try {
  await reload();
  render();
  navigator.storage?.persist?.();
} catch (err) {
  console.error(err);
  view.innerHTML = '<p class="empty">The khata could not open. Leave private browsing, then try again.</p>';
}
