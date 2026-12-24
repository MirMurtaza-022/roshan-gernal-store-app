// Shows a customer where to pay and how much. The details come from the link, and nothing is sent or saved.
import { readPayLink, accountTypes, formatMoney } from './core.js';

// Store pages, and web addresses that belong to the app if it publishes one.
const apps = {
  jazzcash: { android: 'com.techlogix.mobilinkcustomer', ios: 1224617688, at: 'www.jazzcash.com.pk/' },
  easypaisa: { android: 'pk.com.telenor.phoenix', ios: 1227725092, at: 'www.easypaisa.com.pk/' },
  sadapay: { android: 'com.sadapay.app', ios: 1543848524, at: 'sadapay.pk/' },
  nayapay: { android: 'com.nayapay.app', ios: 1621286305, at: 'www.nayapay.com/inapp/home', iosOpens: true },
};
const words = {
  english: { lang: 'en', pay: 'Pay', open: 'Copy number and open {app}', number: 'Copy number', amount: 'Copy amount', copied: 'Copied', failed: 'Not copied. Hold the number to copy it.',
    steps: ['Tap the green button.', 'In the app, choose “Send money” and paste the number.', 'Write {amount} and tap Send.'], own: ['Tap “Copy number”.', 'Open your bank app or wallet and paste the number.', 'Write {amount} and tap Send.'],
    check: 'Before you send, make sure that the app shows this name: {name}', store: 'The app did not open? Tap here, then tap “Open” in the store.', after: 'After you pay, send the screenshot to the shop on WhatsApp.', bad: 'This link is not complete. Use the account number in the WhatsApp message, or ask the shop.' },
  roman: { lang: 'ur-Latn', pay: 'Pay karein:', open: 'Number copy karein aur {app} kholein', number: 'Number copy karein', amount: 'Raqam copy karein', copied: 'Copy ho gaya', failed: 'Copy nahin hua. Number ko daba kar copy karein.',
    steps: ['Green button dabayein.', 'App mein “Send money” chunein aur number paste karein.', '{amount} likhein aur Send dabayein.'], own: ['“Number copy karein” dabayein.', 'Apni bank app ya wallet kholein aur number paste karein.', '{amount} likhein aur Send dabayein.'],
    check: 'Bhejne se pehle dekhein ke app mein yeh naam ho: {name}', store: 'App nahin khuli? Yahan dabayein, phir store mein “Open” dabayein.', after: 'Pay karne ke baad screenshot dukan ko WhatsApp par bhej dein.', bad: 'Yeh link poora nahin hai. WhatsApp paigham wala account number istemal karein, ya dukan se poochein.' },
  urdu: { lang: 'ur', pay: 'ادائیگی کریں:', open: 'نمبر کاپی کریں اور {app} کھولیں', number: 'نمبر کاپی کریں', amount: 'رقم کاپی کریں', copied: 'کاپی ہو گیا', failed: 'کاپی نہیں ہوا۔ نمبر کو دبا کر کاپی کریں۔',
    steps: ['سبز بٹن دبائیں۔', 'ایپ میں ”Send money“ چنیں اور نمبر پیسٹ کریں۔', '{amount} لکھیں اور Send دبائیں۔'], own: ['”نمبر کاپی کریں“ دبائیں۔', 'اپنی بینک ایپ یا والٹ کھولیں اور نمبر پیسٹ کریں۔', '{amount} لکھیں اور Send دبائیں۔'],
    check: 'بھیجنے سے پہلے دیکھیں کہ ایپ میں یہ نام ہو: {name}', store: 'ایپ نہیں کھلی؟ یہاں دبائیں، پھر اسٹور میں ”Open“ دبائیں۔', after: 'ادائیگی کے بعد اسکرین شاٹ دکان کو واٹس ایپ پر بھیج دیں۔', bad: 'یہ لنک مکمل نہیں ہے۔ واٹس ایپ پیغام والا اکاؤنٹ نمبر استعمال کریں، یا دکان سے پوچھیں۔' },
};
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
const storeAddress = a => iphone ? `https://apps.apple.com/pk/app/id${a.ios}` : `https://play.google.com/store/apps/details?id=${a.android}`;
function appAddress(a) {
  const store = storeAddress(a);
  if (iphone) return a.iosOpens ? `https://${a.at}` : store;
  // Android opens the app if it accepts this address. If not, the store page opens, which has an Open button.
  return android ? `intent://${a.at}#Intent;scheme=https;package=${a.android};S.browser_fallback_url=${encodeURIComponent(store)};end` : store;
}

const main = document.querySelector('#pay'), toast = document.querySelector('#toast');
// Text from the link is only ever added as text, never as HTML.
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let timer;
function say(text) { clearTimeout(timer); toast.textContent = text; timer = setTimeout(() => { toast.textContent = ''; }, 3500); }
// Copies at once, so that the link to the app can open in the same tap.
function copyNow(text) {
  const box = make('textarea', { value: text, readOnly: true, className: 'copy' });
  document.body.append(box); box.select(); box.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* not allowed */ }
  box.remove();
  return ok;
}
async function copy(text) {
  if (copyNow(text)) return true;
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// Chrome can ignore a link to an app that is missing. If the page is still in front after a moment, go to the store.
let waiting;
const stopWaiting = () => clearTimeout(waiting);
function storeIfNothingOpens(app) {
  stopWaiting();
  waiting = setTimeout(() => { if (!document.hidden && document.hasFocus()) location.href = storeAddress(app); }, 2200);
}
document.addEventListener('visibilitychange', stopWaiting);
addEventListener('blur', stopWaiting);
addEventListener('pagehide', stopWaiting);

function show() {
  const p = readPayLink(location.pathname, location.hash), x = words[p?.language ?? 'english'];
  document.documentElement.lang = x.lang;
  document.documentElement.dir = p?.language === 'urdu' ? 'rtl' : 'ltr';
  if (!p) return main.replaceChildren(make('div', { className: 'box' }, make('p', { className: 'warn' }, x.bad)));
  const app = apps[p.type], money = formatMoney(p.amount, p.currency), title = p.type === 'bank' ? p.bank : accountTypes[p.type];
  const fill = s => s.replace(/\{(\w+)\}/g, (_, k) => ({ app: title, amount: `\u2066${money}\u2069`, name: `\u2068${p.name}\u2069` })[k]);
  const copyButton = (label, text, cls = '') => make('button', { type: 'button', className: cls, onclick: async () => say(await copy(text) ? x.copied : x.failed) }, label);
  const plain = String(p.amount / 100);
  main.replaceChildren(
    make('header', {}, make('p', {}, `${x.pay} ${p.shop || p.name}`), make('h1', {}, make('bdi', { dir: 'ltr' }, money))),
    make('div', { className: 'box' },
      make('div', { className: 'card' }, make('b', {}, title), make('bdi', { dir: 'ltr' }, p.number), make('span', { dir: 'auto' }, p.name)),
      ...(app ? [make('a', { className: 'button primary', href: appAddress(app), onclick: () => { storeIfNothingOpens(app); copy(p.number).then(ok => say(ok ? x.copied : x.failed)); } }, fill(x.open)),
        make('a', { className: 'store', href: storeAddress(app) }, x.store),
        make('div', { className: 'pair' }, copyButton(x.number, p.number), copyButton(x.amount, plain))]
        : [copyButton(x.number, p.number, 'primary'), copyButton(x.amount, plain)]),
      make('p', { className: 'warn' }, fill(x.check)),
      make('ol', { className: '' }, ...(app ? x.steps : x.own).map(s => make('li', {}, fill(s)))),
      make('p', { className: 'hint' }, x.after)));
}
addEventListener('hashchange', show);
show();
