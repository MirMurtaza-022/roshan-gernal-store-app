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
test('the user can write the message', () => {
  assert.equal(c.buildMessage('Salam { Name }! {AMOUNT} {shop} {other}', { name: '{amount}', shop: 'S', amount: 'Rs 5' }), 'Salam {amount}! Rs 5 S {other}');
  assert.deepEqual(c.validMessages({ roman: 'Hi {name}', urdu: ' ', english: 'x'.repeat(c.maxMessage + 1), other: 'x' }), { roman: 'Hi {name}' });
  for (const bad of [undefined, null, 5, 'text', { roman: 5 }]) assert.deepEqual(c.validMessages(bad), {});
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
  for (const language of ['english', 'roman', 'urdu']) {
    const text = c.paymentText([a, b, { id: '3', type: 'link', bank: '', number: 'https://p.example.com/x', name: 'Shop' }], language);
    assert.match(text, /\nJazzCash: 03001234567 \(Mir\)\nHBL: 123456789012 \(Mir\)\nShop\nhttps:\/\/p\.example\.com\/x\n/);
    assert.doesNotMatch(text, /vercel|link/i);
  }
});
test('payment links in old messages still work', () => {
  assert.deepEqual(c.readPayLink('/bank', '#n=PK36SCBL0000001123456702&h=Mir+%26+%231&b=Bank+%26+Co&s=Ali%27s&l=u&c=%E2%82%A8&a=1250.5'), { type: 'bank', number: 'PK36SCBL0000001123456702', bank: 'Bank & Co', name: 'Mir & #1', amount: 125050, shop: "Ali's", language: 'urdu', currency: '₨' });
  for (const [p, h] of [['/jazzcash', ''], ['/jazzcash', '#n=0300123456&h=A&a=5'], ['/jazzcash', '#n=03001234567&h=A&a=0'], ['/bank', '#n=123456789012&h=A&a=5'], ['/link', '#n=https://x.pk&h=A&a=5'], ['/toString', '#n=03001234567&h=A&a=5']]) assert.equal(c.readPayLink(p, h), null, p + h);
});
test('typing a mobile number', () => {
  for (const [typed, shown] of [['', ''], ['3', '3'], ['3333', '333 3'], ['3333333333', '333 3333333'], ['03333333333', '333 3333333'], ['+92 333 3333333', '333 3333333'], ['0092 333-3333333', '333 3333333'], ['۳۳۳۳', '333 3'], ['33333333334', null], ['033333333334', null]]) assert.equal(c.typeMobile(typed), shown, typed);
  assert.equal(c.mobileDigits('+923333333333'), '3333333333');
  for (const bad of ['+92333333333', '+9233333333333', '+924333333333', '+14155550100', '']) assert.equal(c.mobileDigits(bad), null, bad);
  assert.equal(c.formatPhone('0300 1234567'), '+92 300 1234567');
  assert.equal(c.formatPhone('+14155550100'), '+14155550100');
});
test('typing an amount', () => {
  for (const [typed, shown] of [['', ''], ['500', '500'], ['5000', '5,000'], ['1,0000', '10,000'], ['1234567.5', '1,234,567.5'], ['5000.', '5,000.'], ['.5', '0.5'], ['000', '000'], ['0500', '0,500'], ['0', '0'], ['۵۰۰۰', '5,000'], ['12345678901', null], ['1.234', null]]) {
    assert.equal(c.typeAmount(typed), shown, typed);
    if (c.parseAmount(shown ?? '')) assert.equal(c.parseAmount(shown), c.parseAmount(typed.replace(/^\./, '0.')), typed);
  }
});
test('update list', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../download/update.json', import.meta.url), 'utf8'), build = await readFile(new URL('../android/build.sh', import.meta.url), 'utf8');
  const all = c.newReleases(text, 0), [, code, version] = build.match(/^VERSION_CODE=(\d+) VERSION_NAME=(\S+)/m);
  assert.deepEqual([all[0].code, all[0].version], [Number(code), version]);
  for (const r of all) for (const l of ['english', 'urdu', 'roman']) assert.equal(r.new[l].length, r.new.english.length);
  assert.deepEqual(c.newReleases(text, Number(code)), []);
  assert.deepEqual(c.newReleases(text, 5).map(r => r.version), ['2.9', '2.8', '2.7', '2.6', '2.5', '2.4']);
  for (const bad of [null, '', '<html>', '{}', '{"releases":[null,{"code":"9"},{"code":99,"version":"9","new":{}}]}']) assert.deepEqual(c.newReleases(bad, 0), []);
});
test('history of changes', () => {
  const p = { id: 'p', name: 'Ali', phone: '' }, e = { id: 'e', personId: 'p', type: 'gave', amount: 500, note: '', date: '2026-12-29' }, old = { people: [p], entries: [e], settings: { shop: 'A' } };
  const acts = rows => c.changes(rows, old);
  assert.deepEqual(acts({ people: [{ ...p, id: 'q', name: 'B' }], entries: [{ ...e, id: 'f', personId: 'q' }] }), [{ act: 'addPerson', name: 'B' }, { act: 'add', name: 'B', type: 'gave', amount: 500 }]);
  assert.deepEqual(acts({ entries: [{ ...e, amount: 100 }] }), [{ act: 'edit', name: 'Ali', type: 'gave', amount: 100, wasAmount: 500 }]);
  assert.deepEqual(acts({ entries: [{ ...e, deleted: true }] }), [{ act: 'delete', name: 'Ali', type: 'gave', amount: 500 }]);
  assert.deepEqual(acts({ people: [{ ...p, name: 'Alia' }] }), [{ act: 'editPerson', name: 'Alia', was: 'Ali' }]);
  assert.deepEqual(acts({ people: [{ ...p, remindedOn: 'x' }], settings: [{ shop: 'A', appLanguage: 'urdu' }] }), []);
  assert.deepEqual(c.changes({ people: [p] }, { ...old, people: [{ ...p, deleted: true }] }), [{ act: 'backPerson', name: 'Ali' }]);
  assert.deepEqual(acts({ settings: [{ shop: 'B', accounts: [] }] }).map(h => h.act), ['accounts', 'settings']);
});
test('the database stays small', () => {
  const day = 86400e3, now = 1000 * day, at = n => now - n * day;
  const people = [{ id: 'live', name: 'A', updatedAt: at(400) }, { id: 'new', name: 'B', deleted: true, updatedAt: at(29) }, { id: 'old', name: 'C', deleted: true, updatedAt: at(31) }];
  const entries = [{ id: '1', personId: 'live', updatedAt: at(400) }, { id: '2', personId: 'live', deleted: true, updatedAt: at(31) }, { id: '3', personId: 'old', updatedAt: at(50) }, { id: '4', personId: 'new', updatedAt: at(50) }];
  const history = [{ id: 'x', at: at(91) }, ...Array.from({ length: c.maxHistory + 5 }, (_, i) => ({ id: i, at: now - i }))];
  const r = c.tidy({ people, entries, history }, now), gone = (id, n) => ({ id, deleted: true, gone: true, updatedAt: at(n) });
  assert.deepEqual(r.people, [gone('old', 31)]);
  assert.deepEqual(r.entries, [gone('2', 31), gone('3', 31)]);
  assert.equal(r.oldHistory.length, 6);
  const next = (rows, marks) => rows.map(x => marks.find(m => m.id === x.id) ?? x), again = c.tidy({ people: next(people, r.people), entries: next(entries, r.entries), history: [] }, now);
  assert.deepEqual(again, { people: [], entries: [], oldHistory: [] });
});
test('PIN rules', () => {
  for (const p of ['0000', '7777', '1234', '4321', '7890', '0987']) assert.equal(c.weakPin(p), true, p);
  for (const p of ['2580', '1235', '9071']) assert.equal(c.weakPin(p), false, p);
  assert.equal(c.waitLeft({ wrong: 4, at: 0 }, 0), 0);
  assert.equal(c.waitLeft({ wrong: 5, at: 0 }, 10e3), 20e3);
  assert.equal(c.waitLeft({ wrong: 6, at: 0 }, 0), 60e3);
  assert.equal(c.waitLeft({ wrong: 50, at: 0 }, 0), 3600e3);
  assert.equal(c.waitLeft({ wrong: 5, at: 100e3 }, 0), 30e3);
  assert.equal(c.waitLeft({ wrong: 5, at: 0 }, 31e3), 0);
});
test('Google Drive backup list', () => {
  const f = (device, day, more) => ({ id: day, name: `khanta-${device}-${day}.json.gz`, modifiedTime: `${day}T10:00:00.000Z`, appProperties: { people: '3' }, ...more });
  const list = c.driveFiles([f('aaaaaaaa', '2026-12-01'), f('bbbbbbbb', '2026-12-03'), f('aaaaaaaa', '2026-12-02', { appProperties: undefined }), { id: 'x', name: 'other.txt', modifiedTime: '2026-12-09T10:00:00Z' }, f('aaaaaaaa', '2026-12-04', { modifiedTime: 'bad' }), null], 'aaaaaaaa');
  assert.deepEqual(list.map(x => [x.id, x.here, x.people]), [['2026-12-03', false, 3], ['2026-12-02', true, 0], ['2026-12-01', true, 3]]);
  assert.deepEqual(c.driveFiles(undefined, ''), []);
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
  const code = await readFile(new URL('../public/app.js', import.meta.url), 'utf8') + await readFile(new URL('../public/lock.js', import.meta.url), 'utf8');
  for (const [, k] of code.matchAll(/\b(?:t|w)\('(\w+)'/g)) assert.ok(allWords[k], k);
});
