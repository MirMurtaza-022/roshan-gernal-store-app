// Pure logic: no screen or storage code here. Money is kept as whole paisa.
const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const latinDigits = s => s.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6f0);

export function parseAmount(text) {
  const s = latinDigits(String(text)).replace(/[,\s]/g, '');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) return null;
  const value = Math.round(Number(s) * 100);
  return value > 0 ? value : null;
}

// Commas while the user types: 5000 becomes 5,000. Returns null if there are too many digits.
export function typeAmount(text) {
  const [whole, ...rest] = latinDigits(String(text)).replace(/٫/g, '.').replace(/[^\d.]/g, '').split('.'), part = rest.join('');
  // Zeros at the start stay: the user can delete the 5 of 5,000 and write 6.
  if (whole.length > 10 || part.length > 2) return null;
  return (whole || (rest.length ? '0' : '')).replace(/\B(?=(\d{3})+$)/g, ',') + (rest.length ? `.${part}` : '');
}

export function formatMoney(paisa, currency = 'Rs') {
  const n = Math.abs(paisa) / 100;
  return `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

// Above zero: the person must pay you. Below zero: you must pay the person.
export const balanceOf = entries => entries.reduce((sum, e) => e.deleted ? sum : sum + (e.type === 'gave' ? e.amount : -e.amount), 0);

export function normalizePhone(raw, countryCode = '92') {
  const text = latinDigits(String(raw ?? '')).trim();
  let d = text.replace(/\D/g, '');
  if (!d) return null;
  if (text.startsWith('+')) { /* already international */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = countryCode + d.slice(1);
  else if (!(d.startsWith(countryCode) && d.length >= countryCode.length + 9)) d = countryCode + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

// A Pakistan mobile number is +92 and then 10 digits that start with 3.
export const mobileDigits = raw => {
  const d = normalizePhone(raw, '92');
  return /^923\d{9}$/.test(d ?? '') ? d.slice(2) : null;
};
const spaced = d => d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d;
export const formatPhone = raw => { const d = mobileDigits(raw); return d ? `+92 ${spaced(d)}` : String(raw ?? ''); };
// The part after +92 while the user types or pastes. Returns null if there are more than 10 digits.
export function typeMobile(text) {
  const d = latinDigits(String(text)).replace(/\D/g, '').replace(/^0+/, '').replace(/^92/, '').replace(/^0+/, '');
  return d.length > 10 ? null : spaced(d);
}

// Reminders are due on the last day of a month and for 7 days after it.
// A person counts as reminded if the reminder was opened on or after `since`.
export function reminderWindow(now) {
  const y = now.getFullYear(), m = now.getMonth(), day = now.getDate();
  const lastDay = new Date(y, m + 1, 0);
  if (day === lastDay.getDate()) return { due: true, since: isoDate(lastDay), next: isoDate(lastDay) };
  if (day <= 7) return { due: true, since: isoDate(new Date(y, m, 0)), next: isoDate(lastDay) };
  return { due: false, since: isoDate(now), next: isoDate(lastDay) };
}

export const templates = {
  english: 'Assalam o Alaikum {name},\nThis is a reminder from {shop}. Your remaining balance is {amount}. Please pay when you can. Thank you.',
  roman: 'Assalam o Alaikum {name},\n{shop} ki taraf se yaad dehani: aap ki baqi raqam {amount} hai. Meharbani kar ke ada kar dein. Shukriya.',
  urdu: 'السلام علیکم {name}،\n{shop} کی طرف سے یاد دہانی: آپ کی باقی رقم {amount} ہے۔ مہربانی کر کے ادا کر دیں۔ شکریہ۔',
};
export function buildMessage(template, values) {
  return template.replace(/\{\s*(name|shop|amount)\s*\}/gi, (_, k) => values[k.toLowerCase()]);
}
export const maxMessage = 1000;
// The messages that the user wrote, one for each message language. Keeps only good texts, for example from a backup file.
export const validMessages = m => Object.fromEntries(Object.keys(templates).filter(k => typeof m?.[k] === 'string' && m[k].trim() && m[k].length <= maxMessage).map(k => [k, m[k]]));

// Accounts that customers can pay to. These names are the same in all languages.
export const accountTypes = { jazzcash: 'JazzCash', easypaisa: 'Easypaisa', sadapay: 'SadaPay', nayapay: 'NayaPay', raast: 'Raast ID', bank: 'Bank', link: 'Payment link' };

function validIban(s) {
  if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(s)) return false;
  const digits = [...s.slice(4) + s.slice(0, 4)].map(ch => parseInt(ch, 36)).join('');
  return [...digits].reduce((rest, ch) => (rest * 10 + Number(ch)) % 97, 0) === 1;
}
// Returns the number in its clean form, or null. A wrong number sends money to a stranger, so the check is strict.
export function cleanAccount(type, raw) {
  const text = latinDigits(String(raw ?? '')).trim();
  if (type === 'link') {
    try { const u = new URL(text); return u.protocol === 'https:' && u.hostname.includes('.') && !/\s/.test(text) ? text : null; } catch { return null; }
  }
  if (type === 'bank') {
    const s = text.replace(/[\s-]/g, '').toUpperCase();
    return /^\d{8,20}$/.test(s) || validIban(s) ? s : null;
  }
  if (type === 'nayapay' && /^[\w.-]+@nayapay$/i.test(text)) return text.toLowerCase();
  if (!Object.hasOwn(accountTypes, type) || /[^\d\s+()-]/.test(text)) return null;
  const d = mobileDigits(text);
  return d && '0' + d;
}
export const accountTitle = a => a.type === 'bank' ? a.bank : accountTypes[a.type];
// Keeps only good accounts, for example from a backup file.
export const validAccounts = list => Array.isArray(list) ? list.filter(a => typeof a?.id === 'string' && typeof a.name === 'string' && a.name && typeof a.bank === 'string'
  && (a.type !== 'bank' || a.bank) && cleanAccount(a.type, a.number) === a.number) : [];

const payWords = {
  english: ['You can pay online to:', 'After you pay, please send the screenshot here.'],
  roman: ['Aap yahan online pay kar sakte hain:', 'Pay karne ke baad screenshot yahan bhej dein.'],
  urdu: ['آپ یہاں آن لائن ادائیگی کر سکتے ہیں:', 'ادائیگی کے بعد اسکرین شاٹ یہاں بھیج دیں۔'],
};
// Messages from versions 2.3 to 2.6 have links to the payment page (download/pay.html), so that page still reads them.
// Returns null if the link is damaged.
export function readPayLink(path, hash) {
  const type = path.replace(/^\/|\/$/g, ''), q = new URLSearchParams(hash.replace(/^#/, '')), get = k => (q.get(k) ?? '').trim();
  const number = type === 'link' ? null : cleanAccount(type, get('n')), amount = parseAmount(get('a'));
  if (!number || !amount || !get('h') || (type === 'bank' && !get('b'))) return null;
  return { type, number, amount, name: get('h'), bank: get('b'), shop: get('s'), currency: get('c') || 'Rs', language: { e: 'english', u: 'urdu' }[get('l')] ?? 'roman' };
}
export function paymentText(accounts, language) {
  if (!accounts.length) return '';
  const [first, last] = payWords[language] ?? payWords.roman;
  return `\n\n${first}\n${accounts.map(a => a.type === 'link' ? `${a.name}\n${a.number}` : `${accountTitle(a)}: ${a.number} (${a.name})`).join('\n')}\n\n${last}`;
}

export function whatsappLink(phone, text, { mobile = false, online = true } = {}) {
  const q = encodeURIComponent(text);
  // wa.me is a web page. Without internet, open the WhatsApp app directly; it holds the message until it connects.
  return mobile && !online ? `whatsapp://send?phone=${phone}&text=${q}` : `https://wa.me/${phone}?text=${q}`;
}

// The versions that are newer than this app, newest first. The list comes from the internet, so check each part.
export function newReleases(text, installed) {
  let list;
  try { list = JSON.parse(text)?.releases; } catch { return []; }
  const texts = x => Array.isArray(x) && x.length > 0 && x.every(s => typeof s === 'string');
  return Array.isArray(list) ? list.filter(r => Number.isInteger(r?.code) && r.code > installed && typeof r.version === 'string' && texts(r.new?.english)).sort((a, b) => b.code - a.code) : [];
}

// What changed, for the history. A new record, a change, a deletion and an undo each make one row.
export function changes(rows, old) {
  const out = [], find = (list, id) => list?.find(x => x.id === id);
  const act = (row, before) => !before ? 'add' : row.deleted && !before.deleted ? 'delete' : !row.deleted && before.deleted ? 'back' : 'edit';
  for (const p of rows.people ?? []) {
    const b = find(old.people, p.id), a = act(p, b);
    if (a !== 'edit' || p.name !== b.name || p.phone !== b.phone) out.push({ act: `${a}Person`, name: p.name, ...(a === 'edit' && p.name !== b.name && { was: b.name }) });
  }
  for (const e of rows.entries ?? []) {
    const b = find(old.entries, e.id), a = act(e, b), p = find(rows.people, e.personId) ?? find(old.people, e.personId);
    if (a !== 'edit' || ['amount', 'note', 'date'].some(k => e[k] !== b[k])) out.push({ act: a, name: p?.name ?? '', type: e.type, amount: e.amount, ...(a === 'edit' && e.amount !== b.amount && { wasAmount: b.amount }) });
  }
  const s = rows.settings?.[0], differs = k => JSON.stringify(s[k]) !== JSON.stringify(old.settings[k]);
  if (s) {
    if (differs('accounts')) out.push({ act: 'accounts' });
    if (differs('messages')) out.push({ act: 'message' });
    if (['shop', 'currency', 'language'].some(differs)) out.push({ act: 'settings' });
  }
  return out;
}

// Keeps the database small. After 30 days a deleted record becomes a short mark without its details.
// The mark stays, so that an old backup file cannot bring a deleted amount back.
const day = 86400e3;
export const keepDays = 30, maxHistory = 2000;
export function tidy({ people, entries, history }, now) {
  const old = r => r.deleted && !r.gone && now - r.updatedAt > keepDays * day;
  const mark = (r, time = r.updatedAt) => ({ id: r.id, deleted: true, gone: true, updatedAt: time });
  const lost = new Map(people.filter(p => p.gone || old(p)).map(p => [p.id, p.updatedAt]));
  const newest = [...history].sort((a, b) => b.at - a.at);
  return {
    people: people.filter(old).map(p => mark(p)),
    entries: entries.filter(e => !e.gone && (old(e) || lost.has(e.personId))).map(e => mark(e, Math.max(e.updatedAt, lost.get(e.personId) ?? 0))),
    oldHistory: newest.filter((h, i) => i >= maxHistory || now - h.at > 90 * day).map(h => h.id),
  };
}

// PIN lock. These PINs are the first ones that a person tries.
export const weakPin = pin => /^(\d)\1+$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin);
// After 5 wrong PINs the user must wait: 30 seconds, then two times longer each time, up to 1 hour.
export function waitLeft({ wrong, at }, now) {
  if (wrong < 5) return 0;
  const all = Math.min(30e3 * 2 ** (wrong - 5), 3600e3);
  return Math.max(0, all - Math.max(0, now - at));
}

// The backups in Google Drive, newest first. Drive also gives files that this app version does not know: leave them out.
export function driveFiles(files, device) {
  return (Array.isArray(files) ? files : []).flatMap(f => {
    const m = /^khanta-([0-9a-f]{8})-\d{4}-\d{2}-\d{2}\.json\.gz$/.exec(f?.name), at = Date.parse(f?.modifiedTime);
    return m && at && typeof f.id === 'string' ? [{ id: f.id, at, here: m[1] === device, people: Number(f.appProperties?.people) || 0 }] : [];
  }).sort((a, b) => b.at - a.at);
}

export function validBackup(data) {
  const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  return data?.app === 'roshan-gernal-store' && Array.isArray(data.people) && Array.isArray(data.entries)
    && data.people.every(p => typeof p?.id === 'string' && typeof p.name === 'string' && typeof p.phone === 'string' && Number.isFinite(p.updatedAt))
    && data.entries.every(e => typeof e?.id === 'string' && typeof e.personId === 'string' && ['gave', 'got'].includes(e.type)
      && Number.isSafeInteger(e.amount) && e.amount > 0 && date(e.date) && typeof e.note === 'string' && Number.isFinite(e.updatedAt));
}
