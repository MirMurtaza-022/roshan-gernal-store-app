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
  return template.replace(/\{(name|shop|amount)\}/g, (_, k) => values[k]);
}

export function whatsappLink(phone, text, { mobile = false, online = true } = {}) {
  const q = encodeURIComponent(text);
  // wa.me is a web page. Without internet, open the WhatsApp app directly; it holds the message until it connects.
  return mobile && !online ? `whatsapp://send?phone=${phone}&text=${q}` : `https://wa.me/${phone}?text=${q}`;
}

export function validBackup(data) {
  const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  return data?.app === 'roshan-gernal-store' && Array.isArray(data.people) && Array.isArray(data.entries)
    && data.people.every(p => typeof p?.id === 'string' && typeof p.name === 'string' && typeof p.phone === 'string' && Number.isFinite(p.updatedAt))
    && data.entries.every(e => typeof e?.id === 'string' && typeof e.personId === 'string' && ['gave', 'got'].includes(e.type)
      && Number.isSafeInteger(e.amount) && e.amount > 0 && date(e.date) && typeof e.note === 'string' && Number.isFinite(e.updatedAt));
}
