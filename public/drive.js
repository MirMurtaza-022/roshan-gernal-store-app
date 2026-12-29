// Automatic backup in the user's own Google Drive. The Android app talks to Google (Drive.java).
// When to save: the first time each day, and after changes, when the app opens or the user leaves it.
import { driveFiles, isoDate } from './core.js';

const pause = 10 * 60e3; // The shortest time between two automatic tries.

// save(row, act, details) stores the state. backup() gives { text, mark, people }: `mark` changes when the records change.
export function makeDrive({ native, save, backup, changed }) {
  const waits = {};
  let row = null, triedAt = 0, job = null;
  const ask = (task, ...args) => new Promise(ok => { waits[task]?.({ ok: false, error: 'cancelled' }); waits[task] = ok; native[task](...args); });
  // Called by the Android app.
  window.appDrive = (task, answer) => { const ok = waits[task]; delete waits[task]; ok?.(answer); };
  const store = async (next, act) => { await save(next, act, { name: next.email }); row = next; changed(); };
  // The card then shows the Connect button again.
  const noted = async a => { if (a.error === 'auth' && row?.on && row.error !== 'auth') await store({ ...row, error: 'auth' }); return a; };
  const list = a => a.ok ? { ...a, files: driveFiles(a.files, row?.device) } : a;

  async function send(now) {
    const b = backup();
    // An empty khata must never look like the newest backup, for example on a new phone.
    if (!b.people) return { ok: false, error: 'empty' };
    const day = isoDate(new Date(now)), to = row;
    if (!to.device) throw new Error('no device name');
    const a = await ask('driveSave', to.email, to.device, day, b.people, b.text);
    // The user could stop the backup or change the account in the meantime.
    if (!row?.on || row.email !== to.email) return { ok: false, error: 'cancelled' };
    if (a.ok) await store({ ...row, savedAt: now, mark: b.mark, error: '' });
    else if (a.error !== 'offline' && a.error !== row.error) await store({ ...row, error: a.error });
    return a;
  }
  const run = now => job ??= send(now).finally(() => { job = null; });

  return {
    load(saved) { row = saved ?? null; },
    get ready() { return Boolean(native?.driveConnect); },
    get on() { return Boolean(row?.on); },
    get email() { return row?.email ?? ''; },
    get savedAt() { return row?.savedAt ?? 0; },
    get error() { return row?.error ?? ''; },
    // The user must know if the backup stops: Google asks again, Drive is full, or no backup for 3 days.
    get late() { return Boolean(row?.on) && (['auth', 'full', 'google'].includes(row.error) || (Date.now() - Math.max(row.savedAt, row.since) > 3 * 86400e3 && backup().people > 0)); },
    // The app calls this often. It saves only if there is something to do.
    async tick() {
      const now = Date.now();
      if (!native?.driveSave || !row?.on || job || Math.abs(now - triedAt) < pause) return;
      if (isoDate(new Date(row.savedAt)) === isoDate(new Date(now)) && row.mark === backup().mark) return;
      triedAt = now;
      await run(now);
    },
    async saveNow() { triedAt = Date.now(); if (job) await job; return run(triedAt); },
    async connect() {
      const a = await ask('driveConnect');
      if (!a.ok) return a;
      const device = row?.device ?? [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, '0')).join('');
      await store({ id: 'drive', device, on: true, email: a.email, since: Date.now(), savedAt: 0, mark: '', error: '' }, 'driveOn');
      return list(a);
    },
    async list() { return list(await noted(await ask('driveList', row.email))); },
    get: async id => noted(await ask('driveGet', row.email, id)),
    stop: () => store({ ...row, on: false, error: '' }, 'driveOff'),
  };
}
