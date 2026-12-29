// Records live in IndexedDB on this device. Deleted records stay as marked rows,
// and each row has updatedAt, so that cloud sync can be added later.
// 'device' has the app lock and the state of the Google Drive backup. It never goes into a backup file.
const stores = ['people', 'entries', 'settings', 'history', 'device'];
const opened = new Promise((resolve, reject) => {
  const r = indexedDB.open('roshan-gernal-store', 2);
  r.onupgradeneeded = () => { for (const s of stores) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); resolve(r.result); };
  r.onerror = () => reject(r.error);
});
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('roshan-gernal-store') : null;
export const onOtherTab = fn => { if (channel) channel.onmessage = fn; };

export async function loadAll() {
  const db = await opened, out = {};
  await Promise.all(stores.map(s => new Promise((ok, no) => {
    const r = db.transaction(s).objectStore(s).getAll();
    r.onsuccess = () => { out[s] = r.result; ok(); };
    r.onerror = () => no(r.error);
  })));
  return out;
}
// Saves everything in one transaction: all rows are saved, or none.
export async function save(rows, oldHistory = []) {
  const db = await opened;
  await new Promise((ok, no) => {
    const t = db.transaction(stores, 'readwrite', { durability: 'strict' });
    for (const [store, items] of Object.entries(rows)) for (const i of items) t.objectStore(store).put(i);
    for (const id of oldHistory) t.objectStore('history').delete(id);
    t.oncomplete = ok;
    t.onabort = t.onerror = () => no(t.error);
  });
  channel?.postMessage('changed');
}
