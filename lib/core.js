// The way to the iPhone app around this page (ios/Core.swift). In a browser `native` is false and none of this is used.
const port = globalThis.webkit?.messageHandlers?.core, heard = new Map(), PART = 3 << 20;
export const native = !!port;
if (native) document.documentElement.classList.add('native');

/** Asks the app for something by name; resolves to its answer. */
export async function call(what, about = {}) {
  try { return JSON.parse(await port.postMessage({ what, json: JSON.stringify(about) })); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}
/** A tap the hand feels: 'light', 'heavy', 'select', 'success' or 'error'. Nothing in a browser. */
export const haptic = (kind = 'light') => { if (native) call('haptic', { kind }).catch(() => {}); };
/** Hears what the app tells by itself, one listener per name. */
export const on = (name, listener) => { heard.set(name, listener); };
globalThis.fromCore = (name, value) => { heard.get(name)?.(value); };

/** A file that lies in the app. It never comes into the page as a whole, however long the video is. */
export class Held {
  constructor({ path, name, size, type, note }) { Object.assign(this, { path, name, size, type, note }); }
  async blob() { return (await fetch('/files/' + this.path)).blob(); }
}
export const held = about => about && new Held(about);
/** The same file under another name. */
export const named = (file, name, type) => file instanceof Held ? new Held({ ...file, name }) : new File([file], name, { type });

export const base64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});
const sent = new WeakMap(); // files of the page that the app has by now
async function send(file) {
  let path;
  for (let at = 0; !path || at < file.size; at += PART) ({ path } = await call('append', { path, name: file.name, type: file.type, data: await base64(file.slice(at, at + PART)) }));
  return path;
}
/** Where the app finds a file. */
export function pathOf(file) {
  if (file instanceof Held) return Promise.resolve(file.path);
  if (!sent.has(file)) sent.set(file, send(file).catch(e => { sent.delete(file); throw e; }));
  return sent.get(file);
}

/* What the page keeps: files and projects lie in folders of the app, where iOS does not clear them away. */
const pack = value => JSON.stringify(value, (k, v) => v instanceof Uint8Array ? { bytes: Array.from(v) } : v);
const unpack = text => JSON.parse(text, (k, v) => Array.isArray(v?.bytes) ? Uint8Array.from(v.bytes) : v);
export const shelves = {
  videos: {
    async get(key) { return held((await call('files'))[key]); },
    async put(key, file) { return call('keep', { key, path: await pathOf(file), name: file.name || '', type: file.type || '' }); },
    del: key => call('drop', { key }),
    async all() { return Object.values(await call('files')).map(held); },
    async keys() { return Object.keys(await call('files')); }
  },
  projects: {
    async get(key) { const text = await call('read', { key }); return text ? unpack(text) : undefined; },
    put: (key, value) => call('write', { key, text: pack(value) }),
    del: key => call('erase', { key }),
    async all() { return (await call('projects')).map(unpack); },
    async keys() { return (await this.all()).map(p => p.id); }
  }
};
