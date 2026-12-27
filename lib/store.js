import { shelves, native } from './core.js';
// Tiny IndexedDB wrapper: projects (state), videos (source blobs), fonts (user TTF/OTF).
const STORES = ['projects', 'videos', 'fonts', 'presets', 'images'];
let dbp;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('autosub-typo', 2);
    req.onupgradeneeded = () => STORES.forEach(s => req.result.objectStoreNames.contains(s) || req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
async function run(store, mode, fn) {
  const tx = (await db()).transaction(store, mode);
  const req = fn(tx.objectStore(store));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const own = store => native ? shelves[store] : undefined; // in the iPhone app
export const get = (store, key) => own(store)?.get(key) ?? run(store, 'readonly', s => s.get(key));
export const put = (store, key, value) => own(store)?.put(key, value) ?? run(store, 'readwrite', s => s.put(value, key));
export const del = (store, key) => own(store)?.del(key) ?? run(store, 'readwrite', s => s.delete(key));
export const all = (store) => own(store)?.all() ?? run(store, 'readonly', s => s.getAll());
export const keys = (store) => own(store)?.keys() ?? run(store, 'readonly', s => s.getAllKeys());
// Ask Safari not to evict saved videos/models under storage pressure.
export const persist = () => navigator.storage?.persist?.().catch(() => false);
