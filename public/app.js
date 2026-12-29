import * as c from './core.js';
import { translate, languages, locale } from './i18n.js';
import { loadAll, save, onOtherTab } from './store.js';
import { makeLock } from './lock.js';
import { makeDrive } from './drive.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const top = $('#top'), view = $('#view'), dialog = $('#dialog'), toast = $('#toast');
const native = window.Android; // Present only inside the Android app.
const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
const defaults = { id: 'main', shop: 'Roshan Gernal Store', currency: 'Rs', countryCode: '92', language: 'roman', appLanguage: 'english', updatedAt: 0 };
let people = [], entries = [], history = [], logShown = 100, settings = defaults, query = '', filter = 'all', selected = null, only = null, picked, toastTimer;

async function reload() {
  const d = await loadAll();
  people = d.people; entries = d.entries; history = d.history; lock.load(d.device.find(r => r.id === 'lock')); drive.load(d.device.find(r => r.id === 'drive')); settings = { ...defaults, ...d.settings[0] };
  const bal = balances();
  const n = livePeople().filter(p => (bal.get(p.id) ?? 0) > 0).length;
  native?.setReminder(n, t('notifyTitle'), t('notifyText', { n }));
  document.documentElement.lang = settings.appLanguage === 'english' ? 'en' : settings.appLanguage === 'urdu' ? 'ur' : 'ur-Latn';
  document.documentElement.dir = settings.appLanguage === 'urdu' ? 'rtl' : 'ltr';
  document.querySelectorAll('#tabs span').forEach(s => { s.textContent = t(s.dataset.t); });
}
const logRows = list => list.map(h => ({ id: crypto.randomUUID(), at: Date.now(), ...h }));
// Saves the rows and the history together. `log` replaces the usual history rows.
async function commit(rows, log = c.changes(rows, { people, entries, settings })) {
  await save({ ...rows, history: logRows(log) });
  await reload();
  render();
}
let tidiedAt = 0;
async function tidy() {
  if (lock.locked || Date.now() - tidiedAt < 86400e3) return;
  tidiedAt = Date.now();
  const { oldHistory, ...rows } = c.tidy({ people, entries, history }, tidiedAt);
  if (rows.people.length || rows.entries.length || oldHistory.length) { await save(rows, oldHistory); await reload(); }
}
const t = (key, values) => translate(settings.appLanguage, key, values);
const w = key => esc(t(key));
// Keeps numbers readable inside right-to-left Urdu text.
const cash = n => `<bdi dir="ltr">${esc(money(n))}</bdi>`;
const money = n => c.formatMoney(n, settings.currency);
const livePeople = () => people.filter(p => !p.deleted);
const entriesOf = id => entries.filter(e => e.personId === id && !e.deleted);
const person = id => people.find(p => p.id === id && !p.deleted);
const balances = () => {
  const m = new Map();
  for (const e of entries) if (!e.deleted) m.set(e.personId, (m.get(e.personId) ?? 0) + (e.type === 'gave' ? e.amount : -e.amount));
  return m;
};
const niceDate = s => {
  const now = new Date(), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (s === c.isoDate(now)) return t('today');
  if (s === c.isoDate(y)) return t('yesterday');
  return new Date(s + 'T00:00').toLocaleDateString(locale(settings.appLanguage), { day: 'numeric', month: 'short', year: 'numeric' });
};
const originalMessage = () => c.templates[settings.language] ?? c.templates.roman;
const template = () => c.validMessages(settings.messages)[settings.language] ?? originalMessage();
const messageFor = (p, bal, text = template()) => c.buildMessage(text, { name: p.name, shop: settings.shop || { english: 'our shop', urdu: 'ہماری دکان' }[settings.language] || 'hamari dukan', amount: money(bal) }) + c.paymentText(accounts(), settings.language);
const accounts = () => c.validAccounts(settings.accounts);
const wasReminded = (p, w) => Boolean(p.remindedOn && p.remindedOn >= w.since);

function say(text, undo, time = 7000) {
  clearTimeout(toastTimer);
  toast.textContent = text;
  if (undo) {
    const b = Object.assign(document.createElement('button'), { className: 'plain', textContent: t('undo') });
    b.onclick = () => { toast.textContent = ''; run(undo); };
    toast.append(b);
  }
  toastTimer = setTimeout(() => { toast.textContent = ''; }, undo ? time : 3500);
}
async function run(fn) {
  try { await fn(); } catch (err) { console.error(err); say(t('notSaved')); }
}

const icon = (d, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  back: 'M19 12H5M11 6l-6 6 6 6', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4.5 4.5', plus: 'M12 5v14M5 12h14', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  addUser: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3 20c0-4 3-6 7-6 1.500 0 2.800.3 4 .9M18 14v6M15 17h6', book: 'M6 3h12v18H6zM3 8h3M3 12h3M3 16h3M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 17c0-2 1-3 3-3s3 1 3 3',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 15v2', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4.500l3 2',
  check: 'M5 12.500l4.500 4.500L19 7.500', close: 'M6 6l12 12M18 6L6 18', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', wallet: 'M4 6h13v3M4 6v13h16V9H4M16 14h.01', go: 'M9 6l6 6-6 6', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', chat: 'M4 20l1.500-4A8 8 0 1 1 9 19z',
};
const lock = makeLock({ t, esc, icon, native, save: (row, act, details) => save({ device: row ? [row] : [], history: act ? logRows([{ act, ...details }]) : [] }) });
const drive = makeDrive({
  native, save: (row, act, details) => save({ device: [row], history: act ? logRows([{ act, ...details }]) : [] }),
  // The mark changes with each new, changed or removed row.
  backup: () => { const rows = [...people, ...entries, settings]; return { get text() { return backupText(); }, people: livePeople().length || people.filter(p => !p.gone).length, mark: `${people.length} ${entries.length} ${rows.reduce((m, r) => Math.max(m, r.updatedAt), 0)}` }; },
  changed: () => { const card = $('#drive'); if (card) card.innerHTML = driveCard(); },
});
const hue = s => [...s].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 6, 0);
const initials = name => { const p = name.trim().split(/\s+/).filter(Boolean); return p.length ? [...p[0]][0] + (p.length > 1 && /^[\x00-\x7f]+$/.test(name) ? [...p.at(-1)][0] : '') : '?'; };
const avatar = (name, big = '') => `<span class="av h${hue(name.trim())} ${big}" aria-hidden="true">${esc(initials(name).toUpperCase())}</span>`;
const lastOf = id => entriesOf(id).reduce((a, e) => !a || e.date > a.date || (e.date === a.date && e.createdAt > a.createdAt) ? e : a, null);
const noteOf = e => e.note || t(e.type === 'gave' || e.took ? 'gaveDefault' : 'gotDefault');

function balanceLabel(b) {
  if (b > 0) return `<span class="amt gave">${cash(b)}</span>`;
  if (b < 0) return `<span class="amt got">${cash(b)}<small>${w('youOwe')}</small></span>`;
  return `<span class="amt clear">${w('clear')}</span>`;
}

const filters = { all: () => true, fGet: b => b > 0, fPay: b => b < 0, clear: b => b === 0 };
const lastOfAll = () => new Map(livePeople().map(p => [p.id, lastOf(p.id)]));
// The people that the search and the filter show, newest first.
function shownPeople(bal, last) {
  const q = query.trim().toLowerCase(), numbers = p => { const f = c.formatPhone(p.phone); return `${p.phone} ${f} ${f.replace('+92 ', '0')} ${f.replace(/^\+92 /, '0').replace(' ', '')}`; };
  const recent = p => Math.max(last.get(p.id)?.createdAt ?? 0, p.createdAt ?? 0);
  return livePeople().filter(p => `${p.name} ${numbers(p)}`.toLowerCase().includes(q) && filters[filter](bal.get(p.id) ?? 0)).sort((a, b) => recent(b) - recent(a));
}
function peopleList() {
  const bal = balances(), last = lastOfAll(), found = shownPeople(bal, last);
  if (!livePeople().length) return `<div class="empty"><b>${w('empty')}</b><p>${w('emptyHint')}</p><p>${w('appLang')}</p><div class="chips center">${Object.entries(languages).map(([k, v]) => `<button class="chip" data-act="language" data-id="${k}" aria-pressed="${settings.appLanguage === k}">${v}</button>`).join('')}</div></div>`;
  if (!found.length) return `<p class="empty">${w('noFound')}</p>`;
  return `<ul class="people">${found.map(p => { const e = last.get(p.id); const on = selected?.has(p.id), body = `${on ? `<span class="av on">${icon(I.check)}</span>` : avatar(p.name)}<span class="grow"><b>${esc(p.name)}</b><small>${e ? `${esc(noteOf(e))} · ${esc(niceDate(e.date))}` : w('noRecords')}</small></span>${balanceLabel(bal.get(p.id) ?? 0)}`; return selected ? `<li class="${on ? 'on' : ''}"><button class="row pick" role="checkbox" aria-checked="${on}" data-act="pick" data-id="${esc(p.id)}">${body}</button></li>` : `<li><a class="row" data-person="${esc(p.id)}" href="#/p/${encodeURIComponent(p.id)}">${body}</a><button class="more" data-act="more" data-id="${esc(p.id)}" aria-label="${esc(t('gaveMore', { name: p.name }))}">${icon(I.plus)}</button></li>`; }).join('')}</ul>`;
}

function home() {
  const bal = balances(), live = livePeople().map(p => bal.get(p.id) ?? 0), win = c.reminderWindow(new Date());
  const waiting = win.due ? livePeople().filter(p => (bal.get(p.id) ?? 0) > 0 && !wasReminded(p, win)).length : 0;
  const pay = live.reduce((s, b) => s + Math.max(-b, 0), 0);
  top.innerHTML = selected ? `<div class="bar"><button class="ib" data-act="select-end" aria-label="${w('cancel')}">${icon(I.close)}</button><h1 class="grow" role="status">${esc(t('nSelected', { n: selected.size }))}</h1><button class="headbtn" data-act="select-all">${w('selectAll')}</button></div>` : `<div class="bar"><div class="grow"><h1>Khanta</h1>${settings.shop ? `<small>${esc(settings.shop)}</small>` : ''}</div>${live.length ? `<button class="headbtn" data-act="select">${icon(I.check)}${w('select')}</button>` : ''}</div>
    <div class="totals"><div><span>${w('willGet')}</span><strong>${cash(live.reduce((s, b) => s + Math.max(b, 0), 0))}</strong></div><div><span>${w('mustPayTotal')}</span><strong>${cash(pay)}</strong></div></div>`;
  const news = releases()[0];
  view.innerHTML = `${news && !selected ? `<button class="notice update" data-act="see-update">${icon(I.down)}<span class="grow">${esc(t('update', { v: news.version }))}<small>${w('updateSee')}</small></span>${icon(I.go, 'flip')}</button>` : ''}${waiting && !selected ? `<a class="notice" href="#/remind">${icon(I.bell)}<span>${esc(t('banner', { n: waiting }))}</span></a>` : ''}
    ${drive.late && !selected ? `<a class="notice" href="#/settings">${icon(I.down)}<span>${w('driveLate')}</span></a>` : ''}
    ${live.length && !lock.on && !selected && !localStorage.getItem('noLock') ? `<div class="notice asklock">${icon(I.lock)}<span class="grow">${w('lockAsk')}</span><button class="primary" data-act="lock-make">${w('pinMake')}</button><button class="plain" data-act="lock-later">${w('later')}</button></div>` : ''}
    ${live.length ? `<div class="search">${icon(I.search)}<input id="search" type="search" placeholder="${w('find')}" aria-label="${w('find')}" value="${esc(query)}"></div>
    <div class="chips">${Object.keys(filters).map(f => `<button class="chip" data-act="filter" data-id="${f}" aria-pressed="${filter === f}">${w(f)}</button>`).join('')}</div>` : ''}
    <div id="people">${peopleList()}</div>${selected ? selectBar(bal) : `<button class="fab" data-act="add-person" aria-label="${w('addPerson')}">${icon(I.addUser)}</button>`}`;
}

// What the user can do with the selected people.
const selectBar = bal => {
  const owe = [...selected].some(id => (bal.get(id) ?? 0) > 0);
  return `<div class="actions three"><button data-act="select-remind"${owe ? '' : ' disabled'}>${icon(I.chat)}${w('remindShort')}</button><button data-act="select-paid"${owe ? '' : ' disabled'}>${icon(I.check)}${w('paidFull')}</button><button class="danger" data-act="select-delete"${selected.size ? '' : ' disabled'}>${icon(I.bin)}${w('delShort')}</button></div>`;
};
// A selected person must stay visible, so that nobody is changed by surprise.
const keepShown = () => { if (selected) { const ids = new Set(shownPeople(balances(), lastOfAll()).map(p => p.id)); selected = new Set([...selected].filter(id => ids.has(id))); } };
const stopSelect = () => { selected = null; render(); };
const nameList = (list, bal) => `<ul class="names">${list.map(p => `<li><b class="grow">${esc(p.name)}</b>${balanceLabel(bal.get(p.id) ?? 0)}</li>`).join('')}</ul>`;
function deleteSelected() {
  const list = [...selected].map(person).filter(Boolean), bal = balances(), n = list.length;
  openForm(t('delN', { n }), `<p class="hint">${w('delNHint')}</p>${nameList(list, bal)}`, async () => {
    if (!await lock.confirm()) return false;
    selected = null;
    await commit({ people: list.map(p => ({ ...p, deleted: true, updatedAt: Date.now() })) });
    say(`${t('deleted')}: ${n}`, () => commit({ people: list.map(p => ({ ...p, updatedAt: Date.now() })) }), 12000);
  }, t('delShort')).classList.add('gave');
}
function paidSelected() {
  const bal = balances(), list = [...selected].map(person).filter(p => p && (bal.get(p.id) ?? 0) > 0);
  openForm(t('paidN', { n: list.length }), `<p class="hint">${w('paidNHint')}</p>${nameList(list, bal)}<p class="total"><span>${w('total')}</span><b>${cash(list.reduce((s, p) => s + bal.get(p.id), 0))}</b></p>`, async () => {
    const now = Date.now(), rows = list.map(p => ({ id: crypto.randomUUID(), personId: p.id, type: 'got', amount: bal.get(p.id), note: '', date: c.isoDate(new Date()), createdAt: now, updatedAt: now }));
    selected = null;
    await commit({ entries: rows });
    say(t('saved'), () => commit({ entries: rows.map(e => ({ ...e, deleted: true, updatedAt: Date.now() })) }), 12000);
  }, t('paidFull')).classList.add('got');
}

function personPage(p) {
  const list = entriesOf(p.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt), b = c.balanceOf(list);
  top.innerHTML = `<div class="bar"><a class="ib" href="#/" aria-label="${w('back')}">${icon(I.back, 'flip')}</a>${avatar(p.name)}<div class="grow"><h1>${esc(p.name)}</h1><small><bdi dir="ltr">${esc(c.formatPhone(p.phone))}</bdi>${p.phone ? '' : w('noPhone')}</small></div><button class="ib" data-act="edit-person" aria-label="${w('editPerson')}">${icon(I.edit)}</button></div>`;
  let day = '';
  view.innerHTML = `<div class="due"><span>${w(b > 0 ? 'personOwes' : b < 0 ? 'youOwe' : 'nothing')}</span><strong class="${b > 0 ? 'gave' : 'got'}">${cash(b)}</strong>
    ${b > 0 ? `<button data-act="remind" data-id="${esc(p.id)}">${icon(I.chat)}${w('remindWa')}</button>` : ''}</div>
    <div class="chat">${list.map(e => `${e.date === day ? '' : `<span class="day">${esc(niceDate(day = e.date))}</span>`}<button class="bubble ${e.type}" data-act="edit-entry" data-id="${esc(e.id)}"><small>${w(e.type)}</small><b>${cash(e.amount)}</b><span>${esc(noteOf(e))}</span></button>`).join('') || `<p class="empty">${w('noRecords')}</p>`}</div>
    <div class="actions"><button class="gave-btn" data-act="gave">${w('gave')}</button><button class="got-btn" data-act="got">${w('got')}</button></div>`;
}

function remindPage() {
  const win = c.reminderWindow(new Date()), bal = balances();
  const owing = livePeople().filter(p => (bal.get(p.id) ?? 0) > 0 && (!only || only.has(p.id))).sort((a, b) => wasReminded(a, win) - wasReminded(b, win) || bal.get(b.id) - bal.get(a.id));
  top.innerHTML = `<h1>${w('reminders')}</h1><p>${esc(win.due ? t('dueNow') : t('nextEnd', { date: niceDate(win.next) }))}</p><strong class="big">${esc(t('nPeople', { n: owing.length }))}</strong>`;
  const mine = accounts();
  view.innerHTML = `<a class="contact paylink" href="#/accounts">${icon(I.wallet)}<span class="grow"><b>${w('accounts')}</b><small>${mine.length ? esc([...new Set(mine.map(accountTitle))].join(', ')) : w('accountsAdd')}</small></span>${icon(I.go, 'flip')}</a><button class="contact paylink" data-act="edit-message">${icon(I.edit)}<span class="grow"><b>${w('editMessage')}</b><small>${w('editMessageHint')}</small></span>${icon(I.go, 'flip')}</button>` + (owing.length ? `<p class="hint pad">${w(only ? 'onlySelected' : 'onlyOwing')}</p>${only ? `<button class="plain" data-act="remind-all">${w('showAll')}</button>` : ''}<ul class="people">${owing.map(p => { const done = wasReminded(p, win); return `<li><span class="row">${avatar(p.name)}<span class="grow"><b>${esc(p.name)}</b><small><span class="gave">${cash(bal.get(p.id))}</span>${done ? ` · ${w('opened')}` : ''}</small></span></span><button class="${done ? '' : 'primary'}" data-act="remind" data-id="${esc(p.id)}">${w(!c.normalizePhone(p.phone, settings.countryCode) ? 'addNumber' : done ? 'again' : 'send')}</button></li>`; }).join('')}</ul>` : `<p class="empty">${w('noOwing')}</p>`) + `
    <div class="card"><h2>${w('message')}</h2><p class="preview" dir="auto">${esc(messageFor(...example(owing[0])))}</p><p class="hint">${w('msgHint')}</p></div>`;
}
// A person for the example message. Without one, use a made-up customer.
const example = p => p ? [p, c.balanceOf(entriesOf(p.id))] : [{ name: settings.language === 'urdu' ? 'علی' : 'Ali' }, 120000];
function messageForm() {
  const bal = balances(), sample = example(livePeople().filter(p => (bal.get(p.id) ?? 0) > 0).sort((a, b) => bal.get(b.id) - bal.get(a.id))[0]);
  const form = openForm(t('editMessage'), `<label>${w('message')} (${languages[settings.language] ?? languages.roman})<textarea name="text" rows="7" maxlength="${c.maxMessage}" dir="auto">${esc(template())}</textarea></label>
    <div><p class="hint">${w('msgAdd')}</p><div class="chips">${[['name', 'msgName'], ['shop', 'shop'], ['amount', 'amount']].map(([id, text]) => `<button type="button" class="chip" data-act="message-word" data-id="${id}">+ ${w(text)}</button>`).join('')}</div></div>
    <p class="warn" role="status" hidden>${w('msgNoAmount')}</p>
    <div><h2>${w('msgPreview')}</h2><p class="preview" dir="auto"></p></div>
    <button type="button" class="plain" data-act="message-original">${w('msgOriginal')}</button>`, async f => {
    const text = f.text.replace(/\r\n/g, '\n').trim(), messages = c.validMessages(settings.messages);
    if (!text) return t('eMessage');
    if (text === originalMessage()) delete messages[settings.language]; else messages[settings.language] = text;
    await saveSettings({ messages });
    say(t('saved'));
  });
  const el = form.elements.text, show = () => {
    form.querySelector('.preview').textContent = messageFor(...sample, el.value);
    form.querySelector('.warn').hidden = /\{\s*amount\s*\}/i.test(el.value);
  };
  el.setSelectionRange(el.value.length, el.value.length);
  form.addEventListener('input', show);
  show();
}
function setMessage(change) {
  const el = dialog.querySelector('textarea');
  change(el);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

const typeName = type => type === 'bank' ? t('bank') : type === 'link' ? t('payLink') : c.accountTypes[type];
const accountTitle = a => a.type === 'link' ? t('payLink') : c.accountTitle(a);
function accountsPage() {
  const mine = accounts();
  top.innerHTML = `<div class="bar"><a class="ib" href="#/remind" aria-label="${w('back')}">${icon(I.back, 'flip')}</a><h1>${w('accounts')}</h1></div>`;
  view.innerHTML = `<p class="hint pad gap">${w('accountsHint')}</p><div class="accounts">${mine.map(a => `<button class="account" data-act="edit-account" data-id="${esc(a.id)}"><span class="grow"><b>${esc(accountTitle(a))}</b><bdi dir="ltr">${esc(isMobile(a.type) ? c.formatPhone(a.number) : a.number)}</bdi><small>${esc(a.name)}</small></span>${icon(I.edit)}</button>`).join('')}
    <button class="primary" data-act="add-account">${icon(I.plus)}${w('addAccount')}</button></div>`;
}
const isMobile = type => type !== 'bank' && type !== 'link';
function accountForm(a) {
  const form = openForm(t(a ? 'editAccount' : 'addAccount'), `<div class="kinds" role="radiogroup" aria-label="${w('accounts')}">${Object.keys(c.accountTypes).map(k => `<label><input type="radio" name="type" value="${k}"${k === (a?.type ?? 'jazzcash') ? ' checked' : ''}><span>${esc(typeName(k))}</span></label>`).join('')}</div>
    <label id="bank">${w('bankName')}<input name="bank" maxlength="40" autocomplete="off" placeholder="HBL, Meezan, UBL…" value="${esc(a?.bank)}"></label>
    <label id="mobile">${w('mobileAccount')}${mobileInput('mobile', a && isMobile(a.type) ? a.number : '')}</label>
    <label id="number"><span id="number-label"></span><input name="number" dir="ltr" maxlength="300" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(a && !isMobile(a.type) ? a.number : '')}"></label>
    <label>${w('accountName')}<input name="name" maxlength="60" autocomplete="off" value="${esc(a?.name)}"><small>${w('accountNameHint')}</small></label>
    ${a ? `<button type="button" class="plain danger" data-act="delete-account" data-id="${esc(a.id)}">${w('delAccount')}</button>` : ''}`, async f => {
    const number = c.cleanAccount(f.type, isMobile(f.type) ? fullPhone(f.mobile) : f.number), bank = f.type === 'bank' ? f.bank.trim() : '', name = f.name.trim(), mine = accounts();
    if (f.type === 'bank' && !bank) return t('eBank');
    if (!number) return t(f.type === 'link' ? 'eLink' : f.type === 'bank' ? 'eAccount' : 'ePhone');
    if (!name) return t('eName');
    if (mine.some(x => x.id !== a?.id && x.type === f.type && x.number === number)) return t('eAccountSame');
    if (!await lock.confirm()) return false;
    const row = { id: a?.id ?? crypto.randomUUID(), type: f.type, bank, number, name };
    await saveSettings({ accounts: a ? mine.map(x => x.id === a.id ? row : x) : [...mine, row] });
    say(t('saved'));
  });
  const el = form.elements;
  const show = () => {
    const type = el.type.value;
    $('#bank').hidden = type !== 'bank';
    $('#mobile').hidden = !isMobile(type);
    $('#number').hidden = isMobile(type);
    $('#number-label').textContent = t(type === 'link' ? 'payLink' : 'bankAccount');
    el.number.inputMode = type === 'link' ? 'url' : 'text';
    el.number.placeholder = type === 'link' ? 'https://' : 'PK00 ABCD 0000 0000 0000 0000';
  };
  form.addEventListener('change', show);
  show();
}

const clock = at => new Date(at).toLocaleTimeString(locale(settings.appLanguage), { hour: 'numeric', minute: '2-digit', hour12: true });
const moment = at => `${niceDate(c.isoDate(new Date(at)))}, ${clock(at)}`;
let driveBusy = false;
function driveCard() {
  const off = driveBusy ? ' disabled' : '', again = ['auth', 'google'].includes(drive.error);
  const connect = `<button class="primary" data-act="drive-connect"${off}>${driveBusy ? w('driveWait') : w('driveConnect')}</button>`;
  if (!drive.on) return `<h2>${w('drive')}</h2><p class="hint">${w('driveHint')}</p>${connect}`;
  return `<h2>${w('drive')}</h2><p><bdi>${esc(drive.email)}</bdi><br><b>${drive.savedAt ? esc(t('driveLast', { time: moment(drive.savedAt) })) : w('driveNever')}</b></p>
    ${drive.error ? `<p class="error" role="alert">${w(`drive_${drive.error}`)}</p>` : drive.late ? `<p class="error" role="alert">${w('driveLateHint')}</p>` : ''}
    ${again ? connect : `<button class="primary" data-act="drive-save"${off}>${driveBusy ? w('driveWait') : w('driveSave')}</button>`}
    <button data-act="drive-list"${off}>${w('driveGet')}</button><button class="danger" data-act="drive-stop"${off}>${w('driveStop')}</button>`;
}
// Shows "Please wait" while Google answers. Returns null after an error, which the user sees.
async function driveWork(work) {
  if (driveBusy) return null;
  const show = on => { driveBusy = on; const card = $('#drive'); if (card) card.innerHTML = driveCard(); };
  show(true);
  let a;
  try { a = await work(); } finally { show(false); }
  if (a.ok) return a;
  say(t(`drive_${a.error}`));
  return null;
}
function driveForm(files) {
  if (lock.locked) return;
  if (!files.length) return say(t('driveNone'));
  openForm(t('driveGet'), `<p class="hint">${w('drivePick')}</p>${files.slice(0, 60).map((f, i) => `<label class="pick"><input type="radio" name="file" value="${esc(f.id)}"${i ? '' : ' checked'}><span><b>${esc(moment(f.at))}</b><small>${esc(t('drivePeople', { n: f.people }))} · ${w(f.here ? 'driveHere' : 'driveOther')}</small></span></label>`).join('')}`, async f => {
    if (!await lock.confirm()) return false;
    const a = await drive.get(f.file);
    if (!a.ok) return t(`drive_${a.error}`);
    let data;
    try { data = JSON.parse(a.text); } catch { /* handled below */ }
    if (!c.validBackup(data)) return t('backupBad');
    await restore(data);
  }, t('driveGet'));
}

function settingsPage() {
  top.innerHTML = `<h1>${w('settings')}</h1>`;
  view.innerHTML = `<div class="card"><h2>${w('appLang')}</h2><div class="chips">${Object.entries(languages).map(([k, v]) => `<button class="chip" data-act="language" data-id="${k}" aria-pressed="${settings.appLanguage === k}">${v}</button>`).join('')}</div></div>
    <form class="card" id="settings-form">
    <label>${w('shop')}<input name="shop" maxlength="60" value="${esc(settings.shop)}"><small>${w('shopHint')}</small></label>
    <label>${w('msgLang')}<select name="language">${['roman', 'urdu', 'english'].map(k => `<option value="${k}" ${settings.language === k ? 'selected' : ''}>${languages[k]}</option>`).join('')}</select></label>
    <label>${w('currency')}<input name="currency" maxlength="6" required value="${esc(settings.currency)}"></label>
    <button class="primary">${w('save')}</button></form>
    <div class="card stack"><h2>${w('lock')}</h2><p class="hint">${w(lock.on ? 'lockOn' : 'lockHint')}</p>${lock.on ? `<button data-act="lock-change">${w('pinChange')}</button>${lock.finger || native?.fingerReady?.() ? `<button data-act="lock-finger">${w(lock.finger ? 'fingerOff' : 'finger')}</button>${lock.finger ? '' : `<p class="hint">${w('fingerHint')}</p>`}` : ''}<button class="danger" data-act="lock-off">${w('pinOff')}</button>` : `<button class="primary" data-act="lock-make">${icon(I.lock)}${w('pinMake')}</button>`}</div>
    <a class="contact paylink" href="#/deleted">${icon(I.bin)}<b class="grow">${w('bin')}</b>${icon(I.go, 'flip')}</a>
    <a class="contact paylink" href="#/history">${icon(I.clock)}<span class="grow"><b>${w('history')}</b><small>${w('historyHint')}</small></span>${icon(I.go, 'flip')}</a>
    ${drive.ready ? `<div class="card stack" id="drive">${driveCard()}</div>` : ''}
    <div class="card"><h2>${w('backup')}</h2><p class="hint">${w('backupHint')}</p><div class="pair"><button data-act="export">${w('backupSave')}</button><button data-act="import">${w('backupOpen')}</button></div><input type="file" id="file" accept=".json,application/json" hidden></div>${native?.versionName ? `<div class="card"><p class="hint" id="version">${esc(t('version', { v: native.versionName() }))}</p><button data-act="check-update">${w('updateCheck')}</button></div>` : ''}<p class="hint pad" id="space"></p>`;
  navigator.storage?.estimate?.().then(e => { const p = $('#space'); if (p) p.textContent = t('space', { n: ((e.usage ?? 0) / 1048576).toFixed(1) }); }).catch(() => {});
}

const backBar = title => `<div class="bar"><a class="ib" href="#/settings" aria-label="${w('back')}">${icon(I.back, 'flip')}</a><h1>${esc(title)}</h1></div>`;
function deletedPage() {
  const bal = balances(), now = Date.now(), days = r => Math.max(0, Math.ceil(c.keepDays - (now - r.updatedAt) / 86400e3)), last = r => r.deleted && !r.gone;
  const rows = [...people.filter(last).map(p => ({ r: p, act: 'person-back', name: p.name, side: balanceLabel(bal.get(p.id) ?? 0) })),
    ...entries.filter(e => last(e) && person(e.personId)).map(e => ({ r: e, act: 'entry-back', name: person(e.personId).name, text: `${t(e.type)} · ${noteOf(e)} · ${niceDate(e.date)}`, side: `<span class="amt ${e.type}">${cash(e.amount)}</span>` }))].sort((a, b) => b.r.updatedAt - a.r.updatedAt);
  top.innerHTML = backBar(t('bin'));
  view.innerHTML = `<p class="hint pad gap">${w('binHint')}</p>${rows.length ? `<ul class="log">${rows.map(x => `<li><span class="grow"><b>${esc(x.name)}</b>${x.text ? `<small>${esc(x.text)}</small>` : ''}<small>${esc(t('binDays', { n: days(x.r) }))}</small></span>${x.side}<button data-act="${x.act}" data-id="${esc(x.r.id)}">${w('binBack')}</button></li>`).join('')}</ul>` : `<p class="empty">${w('binEmpty')}</p>`}`;
}
function historyPage() {
  const list = [...history].sort((a, b) => b.at - a.at), time = clock;
  const more = h => [h.type && t(h.type), h.amount && (h.wasAmount ? `${money(h.wasAmount)} → ${money(h.amount)}` : money(h.amount)), h.was && `${h.was} → ${h.name}`, time(h.at)].filter(Boolean).map(s => `<bdi>${esc(s)}</bdi>`).join(' · ');
  let day = '';
  top.innerHTML = backBar(t('history'));
  view.innerHTML = list.length ? `<ul class="log">${list.slice(0, logShown).map(h => { const d = c.isoDate(new Date(h.at)); return `${d === day ? '' : `<li class="day">${esc(niceDate(day = d))}</li>`}<li${/^(delete|pinWrong|pinCode|pinOff|driveO)/.test(h.act) ? ' class="alert"' : ''}><span class="grow"><b>${esc(t(`h_${h.act}`, h))}</b><small>${more(h)}</small></span></li>`; }).join('')}</ul>${list.length > logShown ? `<div class="accounts"><button data-act="log-more">${w('showAll')}</button></div>` : ''}` : `<p class="empty">${w('historyEmpty')}</p>`;
}

function render() {
  const [, page, id] = location.hash.split('/');
  let p;
  try { p = page === 'p' && person(decodeURIComponent(id ?? '')); } catch { p = null; }
  if (page) selected = null;
  if (page !== 'remind') only = null;
  if (page !== 'history') logShown = 100;
  document.body.classList.toggle('person', Boolean(p));
  document.body.classList.toggle('selecting', Boolean(selected));
  if (p) personPage(p); else if (page === 'remind') remindPage(); else if (page === 'accounts') accountsPage(); else if (page === 'settings') settingsPage(); else if (page === 'deleted') deletedPage(); else if (page === 'history') historyPage(); else home();
  const active = page === 'remind' || page === 'accounts' ? '#/remind' : ['settings', 'deleted', 'history'].includes(page) ? '#/settings' : '#/';
  document.querySelectorAll('#tabs a').forEach(a => a.getAttribute('href') === active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
const toNewest = () => scrollTo(0, document.body.classList.contains('person') ? document.body.scrollHeight : 0);

// Opens a full-screen form. onSave returns an error text, false to stay open, or nothing when all is saved.
function openForm(title, html, onSave, button = t('save')) {
  dialog.innerHTML = `<form novalidate><div class="formtop"><button type="button" class="ib" data-act="close" aria-label="${w('cancel')}">${icon(I.back, 'flip')}</button><h2>${esc(title)}</h2></div><div class="fields">${html}</div><div class="formend"><p class="error" role="alert"></p><button class="primary">${esc(button)}</button></div></form>`;
  const form = dialog.querySelector('form');
  let busy = false;
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const error = await onSave(Object.fromEntries(new FormData(form)));
      if (error) form.querySelector('.error').textContent = error; else if (error !== false) dialog.close();
    } catch (err) { console.error(err); form.querySelector('.error').textContent = t('notSaved'); }
    busy = false;
  };
  // Enter goes to the next field, so that it cannot save before the amount is written.
  const inputs = [...form.querySelectorAll('.fields input:not([type=radio])')];
  inputs.forEach((el, i) => { el.enterKeyHint = i < inputs.length - 1 ? 'next' : 'done'; });
  form.onkeydown = ev => {
    const next = inputs.includes(ev.target) && inputs.slice(inputs.indexOf(ev.target) + 1).find(el => el.offsetParent);
    if (ev.key === 'Enter' && next) { ev.preventDefault(); next.focus(); }
  };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  return form;
}
const amountField = (label, value = '', full = 0, choice = '') => `<div class="money"><label for="amount">${esc(label)}</label>${choice}<span class="moneybox"><i>${esc(settings.currency)}</i><input class="amount-input" id="amount" name="amount" inputmode="decimal" data-live="amount" autocomplete="off" placeholder="0" value="${esc(c.typeAmount(value) ?? value)}"></span></div>
  <div class="chips center">${[100, 500, 1000].map(n => `<button type="button" class="chip" data-act="plus" dir="ltr" data-id="${n}">+${n.toLocaleString('en-US')}</button>`).join('')}${full > 0 ? `<button type="button" class="chip" data-act="full" data-id="${full / 100}">${w('full')}</button>` : ''}</div>`;
// +92 is fixed. The user writes the 10 digits after it.
const mobileInput = (name, value = '') => { const v = c.typeMobile(c.mobileDigits(value) ?? ''); return `<span class="phonebox"><i>+92</i><input name="${name}" type="tel" data-live="mobile" dir="ltr" autocomplete="off" placeholder="333 3333333" value="${v}"><em>${v.replace(' ', '').length}/10</em></span>`; };
const fullPhone = typed => typed.trim() ? `+92${typed.replace(/\D/g, '')}` : '';
const isOther = phone => Boolean(phone && !c.mobileDigits(phone)); // Written before +92 was fixed.
const nameAndPhone = p => `<label>${w('name')}<input name="name" maxlength="80" autocomplete="off" value="${esc(p?.name)}"></label>
  <label>${w('phone')}${mobileInput('phone', p?.phone)}<small>${isOther(p?.phone) ? esc(t('oldNumber', { phone: p.phone })) : w('phoneHint')}</small></label>`;
const contactButton = () => native ? `<button type="button" class="contact" data-act="contact">${icon(I.book)}<span class="grow"><b>${w('contacts')}</b><small>${w('contactsHint')}</small></span>${icon(I.go, 'flip')}</button>` : '';

// People already in the khata with this number, or whose name starts the same way.
function samePeople(name, phone) {
  const n = name.trim().toLowerCase(), d = c.normalizePhone(phone, settings.countryCode);
  return livePeople().filter(p => (d && c.normalizePhone(p.phone, settings.countryCode) === d) || (n.length > 1 && p.name.toLowerCase().startsWith(n))).slice(0, 3);
}

function editForm(p) {
  const form = openForm(t('editPerson'), `${contactButton()}${nameAndPhone(p)}<button type="button" class="plain danger" data-act="delete-person" data-id="${esc(p.id)}">${w('del')}</button>`, async f => {
    if (!f.name.trim()) return t('eName');
    const typed = fullPhone(f.phone), phone = !typed && isOther(p.phone) ? p.phone : typed;
    if (typed && !c.mobileDigits(typed)) return t('ePhone');
    await commit({ people: [{ ...p, name: f.name.trim(), phone, updatedAt: Date.now() }] });
    say(t('saved'));
  });
  picked = (name, phone) => fillContact(form, name, phone);
}
function fillContact(form, name, phone) {
  form.elements.name.value = name;
  form.elements.phone.value = c.mobileDigits(phone) ?? '';
  form.elements.phone.dispatchEvent(new Event('input', { bubbles: true }));
  form.querySelector('.error').textContent = c.mobileDigits(phone) ? '' : t('eContact');
}

// 'gave': they took from you, so they must pay. 'got': you took from them, so you must pay.
const whoTook = () => `<div class="who" role="radiogroup" aria-label="${w('amount')}">${[['gave', 'theyTook'], ['got', 'youTook']].map(([type, word], i) => `<label class="${type}"><input type="radio" name="type" value="${type}"${i ? '' : ' checked'}><span>${w(word)}</span></label>`).join('')}</div>`;

function addForm() {
  let warned = '';
  const form = openForm(t('addPerson'), `<div id="face">${avatar('', 'xl')}</div>${contactButton()}<div id="same"></div>${nameAndPhone()}${amountField(t('amount'), '', 0, whoTook())}
    <label>${w('what')}<input name="note" maxlength="120" autocomplete="off" placeholder="${w('whatGave')}"></label>`, async f => {
    const name = f.name.trim(), phone = fullPhone(f.phone), now = Date.now(), d = c.normalizePhone(phone, settings.countryCode);
    if (!name) return t('eName');
    if (phone && !c.mobileDigits(phone)) return t('ePhone');
    const amount = f.amount.trim() && !/^[0,]+$/.test(f.amount.trim()) ? c.parseAmount(f.amount) : 0;
    if (amount === null) return t('eAmount');
    if (d && warned !== d && livePeople().some(p => c.normalizePhone(p.phone, settings.countryCode) === d)) { warned = d; dialog.scrollTop = 0; return t('eSame'); }
    const id = crypto.randomUUID();
    await commit({ people: [{ id, createdAt: now, name, phone, updatedAt: now }], entries: amount ? [{ id: crypto.randomUUID(), personId: id, type: f.type, ...(f.type === 'got' && { took: true }), amount, note: f.note.trim(), date: c.isoDate(new Date()), createdAt: now, updatedAt: now }] : [] });
    location.hash = `#/p/${id}`;
    say(t('saved'));
  });
  const el = form.elements;
  const refresh = () => {
    $('#face').innerHTML = avatar(el.name.value, 'xl');
    const bal = balances(), same = samePeople(el.name.value, fullPhone(el.phone.value));
    $('#same').innerHTML = same.length ? `<small>${w('already')}</small>${same.map(p => `<button type="button" class="contact" data-act="same" data-id="${esc(p.id)}">${avatar(p.name)}<b class="grow">${esc(p.name)}</b>${balanceLabel(bal.get(p.id) ?? 0)}</button>`).join('')}` : '';
  };
  form.addEventListener('input', refresh);
  picked = (name, phone) => {
    const d = c.normalizePhone(phone, settings.countryCode), old = d && livePeople().find(p => c.normalizePhone(p.phone, settings.countryCode) === d);
    // The friend is already here: go directly to the new amount.
    if (old) return entryForm(old.id, el.type.value, null, el.amount.value, el.note.value);
    fillContact(form, name, phone); (c.mobileDigits(phone) ? el.amount : el.phone).focus();
  };
}

function entryForm(personId, type, e, amount = '', note = '') {
  const p = person(personId), before = c.balanceOf(entriesOf(personId).filter(x => x.id !== e?.id));
  const form = openForm(`${t(type)}: ${p.name}`, `${amountField(t('amount'), e ? e.amount / 100 : amount, type === 'got' && !e ? before : 0)}
    <div class="sum" aria-live="polite"></div>
    <label>${w('what')}<input name="note" maxlength="120" autocomplete="off" placeholder="${w(type === 'gave' ? 'whatGave' : 'whatGot')}" value="${esc(e?.note ?? note)}"></label>
    <label>${w('date')}<input name="date" type="date" value="${esc(e?.date ?? c.isoDate(new Date()))}"></label>
    ${e ? `<button type="button" class="plain danger" data-act="delete-entry" data-id="${esc(e.id)}">${w('delEntry')}</button>` : ''}`, async f => {
    const value = c.parseAmount(f.amount), now = Date.now();
    if (!value) return t('eAmount');
    if (!f.date) return t('eDate');
    await commit({ entries: [{ ...(e ?? { id: crypto.randomUUID(), personId, type, createdAt: now }), amount: value, note: f.note.trim(), date: f.date, updatedAt: now }] });
    toNewest();
    say(t('saved'));
  });
  form.classList.add(type);
  const total = () => {
    const after = before + (type === 'gave' ? 1 : -1) * (c.parseAmount(form.elements.amount.value) ?? 0);
    const part = n => `<b class="${n > 0 ? 'gave' : 'got'}">${cash(n)}</b><small>${w(n > 0 ? 'personOwes' : n < 0 ? 'youOwe' : 'clear')}</small>`;
    form.querySelector('.sum').innerHTML = `<div><span>${w('before')}</span>${part(before)}</div>${icon(I.go, 'flip')}<div><span>${w('after')}</span>${part(after)}</div>`;
  };
  form.addEventListener('input', total);
  total();
  form.elements.amount.focus();
}

async function remind(id) {
  const p = person(id), phone = c.normalizePhone(p.phone, settings.countryCode);
  if (!phone) return editForm(p);
  const text = messageFor(p, c.balanceOf(entriesOf(id)));
  const url = c.whatsappLink(phone, text, { mobile, online: navigator.onLine });
  // Open first: browsers block windows that open after a wait.
  if (native) { if (!native.openWhatsApp(phone, text)) return say(t('noWa')); }
  else if (url.startsWith('whatsapp:')) location.href = url; else window.open(url, '_blank', 'noopener');
  await commit({ people: [{ ...p, remindedOn: c.isoDate(new Date()), updatedAt: Date.now() }] });
}

// The app keeps the last list of versions, so the message also shows without internet.
let askedByUser = false, checkedAt = 0, retries = 0;
const releases = () => native?.versionCode ? c.newReleases(localStorage.getItem('releases'), native.versionCode()) : [];
function checkUpdate(byUser = false) {
  if (!native?.checkUpdate) return;
  askedByUser = byUser; checkedAt = Date.now();
  native.checkUpdate();
}
function updateForm() {
  const news = releases();
  if (lock.locked) return;
  if (!news.length) return say(t('updateNone'));
  openForm(t('update', { v: news[0].version }), `${news.map(r => `<div><h2>${esc(t('version', { v: r.version }))}</h2><ul class="news">${(r.new[settings.appLanguage] ?? r.new.english).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>`).join('')}<p class="hint">${w('updateHint')}</p><p id="progress" role="status"></p>`, async () => { native.startUpdate(); return false; }, t('updateNow'));
}
window.appUpdate = list => {
  // Slow internet: try again soon, and also when the user comes back to the app.
  if (list) retries = 0; else { checkedAt = 0; if (!askedByUser && retries < 3) setTimeout(() => { if (!document.hidden && !checkedAt) checkUpdate(); }, 10000 * 2 ** retries++); }
  if (list) localStorage.setItem('releases', list);
  if (askedByUser) { askedByUser = false; if (!list) say(t('updateOffline')); else if (!dialog.open) updateForm(); }
  // Do not disturb the search or typed settings.
  if (list && !dialog.open && !query && !/^#\/(p|remind|settings|accounts|deleted|history)/.test(location.hash)) render();
};
window.appUpdateState = (state, n) => {
  const text = t({ progress: 'updating', confirm: 'updateConfirm', permission: 'updateAllow', cancelled: 'updateCancelled' }[state] ?? 'updateFail', { n }), place = $('#progress');
  if (place) { place.textContent = text; place.scrollIntoView({ block: 'nearest' }); } else if (state !== 'progress') say(text);
};

function backupText() {
  const kept = list => list.filter(r => !r.gone);
  return JSON.stringify({ app: 'roshan-gernal-store', version: 1, people: kept(people), entries: kept(entries), settings });
}
function exportBackup() {
  const text = backupText(), name = `khanta-backup-${c.isoDate(new Date())}.json`;
  if (native) return native.saveBackup(name, text);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say(t('backupOk'));
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* handled below */ }
  if (!c.validBackup(data)) return say(t('backupBad'));
  await restore(data);
}
async function restore(data) {
  // Merge: the newest copy of each record stays, so a restore never erases newer work.
  const newer = (incoming, mine) => { const m = new Map(mine.map(r => [r.id, r.updatedAt])); return incoming.filter(r => r.updatedAt > (m.get(r.id) ?? -1)); };
  const rows = { people: newer(data.people, people), entries: newer(data.entries, entries) };
  const s = data.settings;
  if (s && s.updatedAt > settings.updatedAt && ['shop', 'currency', 'countryCode', 'language'].every(k => typeof s[k] === 'string')) rows.settings = [{ ...s, accounts: s.accounts ? c.validAccounts(s.accounts) : settings.accounts, messages: s.messages ? c.validMessages(s.messages) : settings.messages, id: 'main' }];
  // A new phone can have newer settings but no accounts or messages yet: take them from the backup.
  else if ((s?.accounts && !settings.accounts) || (s?.messages && !settings.messages)) rows.settings = [{ ...settings, accounts: settings.accounts ?? c.validAccounts(s.accounts), messages: settings.messages ?? c.validMessages(s.messages), updatedAt: Date.now() }];
  await commit(rows, [{ act: 'restore', n: rows.entries.length }]);
  say(t('restored', { n: rows.entries.length }));
}

function setAmount(change) {
  const input = dialog.querySelector('[name=amount]'), now = c.parseAmount(input.value) ?? 0;
  input.value = change(now) / 100;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const saveSettings = async change => { await commit({ settings: [{ ...settings, ...change, id: 'main', updatedAt: Date.now() }] }); };
const actions = {
  'add-person': addForm,
  'edit-person': () => editForm(currentPerson()),
  more: id => entryForm(id, 'gave'),
  same: id => { const el = dialog.querySelector('form').elements; entryForm(id, el.type.value, null, el.amount.value, el.note.value); },
  gave: () => entryForm(currentPerson().id, 'gave'),
  got: () => entryForm(currentPerson().id, 'got'),
  plus: n => setAmount(now => now + n * 100),
  full: n => setAmount(() => Math.round(n * 100)),
  contact: () => native.pickContact(),
  filter: f => { filter = f; keepShown(); render(); },
  select: () => { selected = new Set(); render(); },
  pick: id => { if (!selected.delete(id)) selected.add(id); render(); },
  'select-all': () => { const all = shownPeople(balances(), lastOfAll()).map(p => p.id); selected = new Set(all.every(id => selected.has(id)) ? [] : all); render(); },
  'select-end': stopSelect,
  'select-delete': deleteSelected,
  'select-paid': paidSelected,
  'select-remind': () => { only = new Set(selected); location.hash = '#/remind'; },
  'remind-all': () => { only = null; render(); },
  'lock-make': async () => { if (await lock.create()) { await reload(); render(); say(t('h_pinOn')); } },
  'lock-later': () => { localStorage.setItem('noLock', '1'); render(); },
  'lock-change': async () => { if (await lock.change()) { await reload(); render(); say(t('h_pinChange')); } },
  'lock-off': async () => { if (await lock.remove()) { await reload(); render(); say(t('h_pinOff')); } },
  'lock-finger': async () => { const on = !lock.finger; if (await lock.setFinger(on)) { await reload(); render(); say(t(on ? 'h_fingerOn' : 'h_fingerOff')); } },
  'person-back': async id => { const { deleted, ...p } = people.find(x => x.id === id); await commit({ people: [{ ...p, updatedAt: Date.now() }] }); say(t('h_backPerson', p)); },
  'entry-back': async id => { const { deleted, ...e } = entries.find(x => x.id === id); await commit({ entries: [{ ...e, updatedAt: Date.now() }] }); say(t('h_back', person(e.personId))); },
  'log-more': () => { logShown = Infinity; render(); },
  language: async l => { await saveSettings({ appLanguage: l }); },
  'edit-entry': id => { const e = entries.find(x => x.id === id); entryForm(e.personId, e.type, e); },
  'delete-entry': async id => {
    const e = entries.find(x => x.id === id);
    if (!await lock.confirm()) return;
    await commit({ entries: [{ ...e, deleted: true, updatedAt: Date.now() }] });
    dialog.close();
    say(t('deleted'), () => commit({ entries: [{ ...e, updatedAt: Date.now() }] }));
  },
  'delete-person': async id => {
    const p = person(id);
    if (!await lock.confirm()) return;
    await commit({ people: [{ ...p, deleted: true, updatedAt: Date.now() }] });
    dialog.close();
    location.hash = '#/';
    say(`${t('deleted')}: ${p.name}`, () => commit({ people: [{ ...p, updatedAt: Date.now() }] }));
  },
  'see-update': updateForm,
  'check-update': () => checkUpdate(true),
  'edit-message': messageForm,
  'message-original': () => setMessage(el => { el.value = originalMessage(); }),
  'message-word': k => setMessage(el => {
    const at = el.selectionStart, space = at && !/\s/.test(el.value[at - 1]) ? ' ' : '';
    if (el.value.length + k.length + 3 <= c.maxMessage) el.setRangeText(`${space}{${k}}`, at, el.selectionEnd, 'end');
    el.focus();
  }),
  'add-account': () => accountForm(),
  'edit-account': id => accountForm(accounts().find(a => a.id === id)),
  'delete-account': async id => {
    const old = accounts();
    if (!await lock.confirm()) return;
    await saveSettings({ accounts: old.filter(a => a.id !== id) });
    dialog.close();
    say(t('deleted'), () => saveSettings({ accounts: old }));
  },
  'drive-connect': async () => {
    if (!await lock.confirm()) return;
    const a = await driveWork(() => drive.connect());
    if (!a) return;
    // A new phone: offer the old records first. An empty khata is never saved.
    if (!people.some(p => !p.gone) && a.files.length) return driveForm(a.files);
    if (!people.some(p => !p.gone)) return say(t('h_driveOn', { name: drive.email }));
    if (await driveWork(() => drive.saveNow())) say(t('backupOk'));
  },
  'drive-save': async () => { if (await driveWork(() => drive.saveNow())) say(t('backupOk')); },
  'drive-list': async () => { const a = await driveWork(() => drive.list()); if (a) driveForm(a.files); },
  'drive-stop': () => openForm(t('driveStop'), `<p>${esc(t('driveStopHint', { name: drive.email }))}</p>`, async () => { if (!await lock.confirm()) return false; await drive.stop(); await reload(); }, t('driveStop')),
  remind, close: () => dialog.close(), export: exportBackup, // The browser opens the file list only soon after a tap, so a fingerprint is not enough here.
  import: async () => { if (await lock.confirm(true)) $('#file').click(); },
};
function currentPerson() {
  const [, page, id] = location.hash.split('/');
  return page === 'p' ? person(decodeURIComponent(id)) : undefined;
}

// Adds commas and spaces while the user types, and keeps the cursor at the same digit.
document.addEventListener('input', ev => {
  const el = ev.target, kind = el.dataset?.live;
  if (!kind) return;
  const digits = s => s.replace(/[^\d.]/g, '').length;
  const text = (kind === 'mobile' ? c.typeMobile : c.typeAmount)(el.value), after = el.value.length - (el.selectionStart ?? el.value.length);
  let right = digits(el.value.slice(el.value.length - after));
  const shown = text ?? el.dataset.last ?? el.defaultValue; // Too many digits: keep the number as it was.
  if (shown !== el.value) {
    el.value = shown;
    let at = shown.length;
    while (right > 0 && at > 0) if (/[\d.]/.test(shown[--at])) right--;
    while (at > 0 && at < shown.length && /[, ]/.test(shown[at - 1])) at--;
    if (document.activeElement === el) el.setSelectionRange(at, at);
  }
  el.dataset.last = shown;
  if (kind === 'mobile') el.nextElementSibling.textContent = `${digits(shown)}/10`;
}, true);
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (b) run(() => actions[b.dataset.act](b.dataset.id));
});
document.addEventListener('input', ev => {
  if (ev.target.id === 'search') { query = ev.target.value; if (selected) { const n = selected.size; keepShown(); if (selected.size !== n) { const at = ev.target.selectionStart; render(); $('#search').focus(); $('#search').setSelectionRange(at, at); return; } } $('#people').innerHTML = peopleList(); }
});
// A long press on a person starts the selection.
document.addEventListener('contextmenu', ev => {
  const row = ev.target.closest?.('a[data-person]');
  if (!row) return;
  ev.preventDefault();
  selected = new Set([row.dataset.person]);
  render();
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'file' && ev.target.files[0]) { const f = ev.target.files[0]; ev.target.value = ''; run(() => importBackup(f)); }
});
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'settings-form') return;
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  run(async () => {
    await saveSettings({ shop: f.shop.trim(), language: f.language, currency: f.currency.trim() || 'Rs' });
    say(t('saved'));
  });
});
addEventListener('hashchange', () => { if (dialog.open) dialog.close(); render(); toNewest(); });
// The keyboard makes the screen smaller: keep the field in use above the Save button.
const showField = () => { if (dialog.open && dialog.contains(document.activeElement) && document.activeElement.matches('input,textarea')) document.activeElement.scrollIntoView({ block: 'center' }); };
addEventListener('resize', () => requestAnimationFrame(showField));
dialog.addEventListener('focusin', () => requestAnimationFrame(showField));
// Ask for the PIN after 1 minute away. A changed phone clock also locks.
let leftAt = null;
const awayTooLong = () => { const at = leftAt; leftAt = null; if (!at) return false; const d = Date.now() - at.clock; return d < 0 || d > 60e3 || performance.now() - at.run > 60e3; };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = { clock: Date.now(), run: performance.now() }; return; }
  if (awayTooLong()) lock.lock().then(async opened => { if (opened) await reload(); await tidy(); if (opened && location.hash === '#/history') render(); }).catch(console.error);
});
// Save to Google Drive when the user opens or leaves the app, and also while it stays open.
const driveTick = () => drive.tick().catch(console.error);
document.addEventListener('visibilitychange', driveTick);
setInterval(driveTick, 5 * 60e3);
// Refresh when the app comes back: the date can be different now. Keep typed text on Settings.
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!location.hash.startsWith('#/settings')) render(); if (Date.now() - checkedAt > 6 * 3600e3) checkUpdate(); });
onOtherTab(() => run(async () => { await reload(); if (!location.hash.startsWith('#/settings')) render(); }));
// Called by the Android app.
window.appBack = () => {
  if (lock.open) return lock.back();
  if (dialog.open) { dialog.close(); return true; }
  if (selected) { stopSelect(); return true; }
  if (['#/deleted', '#/history'].includes(location.hash)) { location.hash = '#/settings'; return true; }
  if (location.hash === '#/accounts') { location.hash = '#/remind'; return true; }
  if (location.hash && location.hash !== '#/') { location.hash = '#/'; return true; }
  return false;
};
window.appSaved = ok => say(t(ok ? 'backupOk' : 'notSaved'));
window.appContact = (name, phone) => { if (dialog.open) picked?.(name, phone); };

try {
  await reload();
  navigator.storage?.persist?.();
  if (lock.on) { view.innerHTML = ''; await lock.lock(); await reload(); }
  await tidy().catch(console.error); // The khata must open also if the phone has no free space.
  render();
  toNewest();
  checkUpdate();
  driveTick();
} catch (err) {
  console.error(err);
  view.innerHTML = `<p class="empty">${w('cantOpen')}</p>`;
}
