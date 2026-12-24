import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../public/core.js';
test('amounts', () => {
  assert.equal(c.parseAmount('1,250.50'), 125050);
  assert.equal(c.parseAmount('۵۰۰'), 50000);
  for (const bad of ['', '0', '-5', 'abc', '1.234', '1e5']) assert.equal(c.parseAmount(bad), null, bad);
  assert.equal(c.formatMoney(125050), 'Rs 1,250.50');
  assert.equal(c.formatMoney(-50000), 'Rs 500');
});
test('balance ignores deleted entries', () => {
  assert.equal(c.balanceOf([{ type: 'gave', amount: 500 }, { type: 'got', amount: 200 }, { type: 'gave', amount: 999, deleted: true }]), 300);
});
test('phones', () => {
  for (const p of ['0300 1234567', '+92 300 1234567', '00923001234567', '923001234567', '3001234567']) assert.equal(c.normalizePhone(p), '923001234567', p);
  assert.equal(c.normalizePhone('+1 415 555 0100'), '14155550100');
  assert.equal(c.normalizePhone('123'), null);
  assert.equal(c.normalizePhone(''), null);
});
test('reminder window', () => {
  const w = (y, m, d) => c.reminderWindow(new Date(y, m - 1, d));
  assert.deepEqual(w(2026, 12, 31), { due: true, since: '2026-12-31', next: '2026-12-31' });
  assert.deepEqual(w(2027, 1, 3), { due: true, since: '2026-12-31', next: '2027-01-31' });
  assert.equal(w(2026, 12, 23).due, false);
  assert.equal(w(2028, 2, 28).due, false);
  assert.equal(w(2028, 2, 29).due, true);
});
test('message and link', () => {
  const m = c.buildMessage(c.templates.english, { name: '$& Ali', shop: 'A&B', amount: 'Rs 5' });
  assert.match(m, /\$& Ali/);
  assert.equal(new URL(c.whatsappLink('92300', m)).searchParams.get('text'), m);
  assert.match(c.whatsappLink('92300', m, { mobile: true, online: false }), /^whatsapp:/);
});
test('payment accounts', () => {
  for (const n of ['0300 1234567', '+92 300-1234567', '۰۳۰۰۱۲۳۴۵۶۷']) assert.equal(c.cleanAccount('jazzcash', n), '03001234567', n);
  for (const n of ['', '0300123456', '030012345678', '0421234567', 'abc 03001234567', '+14155550100']) assert.equal(c.cleanAccount('easypaisa', n), null, n);
  assert.equal(c.cleanAccount('nayapay', 'Ali.Khan@NayaPay'), 'ali.khan@nayapay');
  assert.equal(c.cleanAccount('bank', 'pk36 scbl 0000 0011 2345 6702'), 'PK36SCBL0000001123456702');
  assert.equal(c.cleanAccount('bank', 'PK36SCBL0000001123456703'), null);
  assert.equal(c.cleanAccount('bank', '1234-5678 9012'), '123456789012');
  assert.equal(c.cleanAccount('link', 'https://pay.example.com/x?a=1'), 'https://pay.example.com/x?a=1');
  for (const n of ['http://pay.example.com', 'javascript:alert(1)', 'pay.example.com']) assert.equal(c.cleanAccount('link', n), null, n);
  assert.equal(c.cleanAccount('other', '03001234567'), null);
  const a = { id: '1', type: 'jazzcash', bank: '', number: '03001234567', name: 'Mir' }, b = { id: '2', type: 'bank', bank: 'HBL', number: '123456789012', name: 'Mir' };
  assert.deepEqual(c.validAccounts([a, b, null, { ...a, number: '5' }, { ...b, bank: '' }]), [a, b]);
  assert.deepEqual(c.validAccounts(undefined), []);
  assert.equal(c.paymentText([], 'roman'), '');
  for (const lang of ['english', 'roman', 'urdu']) assert.match(c.paymentText([a, b], lang), /\nJazzCash: 03001234567 \(Mir\)\nHBL: 123456789012 \(Mir\)\n/);
});
test('backup check', () => {
  assert.equal(c.validBackup({ app: 'roshan-gernal-store', people: [], entries: [] }), true);
  assert.equal(c.validBackup({ app: 'roshan-gernal-store', people: [], entries: [{ id: 'x', amount: '5' }] }), false);
  assert.equal(c.validBackup(null), false);
});
test('every text exists in all languages with the same values', async () => {
  const { allWords } = await import('../public/i18n.js');
  const { readFile } = await import('node:fs/promises');
  const slots = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [k, row] of Object.entries(allWords)) {
    assert.equal(row.length, 3, k);
    for (const s of row) { assert.ok(s, k); assert.equal(slots(s), slots(row[0]), k); }
  }
  const code = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  for (const [, k] of code.matchAll(/\b(?:t|w)\('(\w+)'/g)) assert.ok(allWords[k], k);
});
