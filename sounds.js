// The user's own sounds, kept on the phone in two groups to be used again in any project: music and effects.
import * as store from './lib/store.js';
import { probe, extractAudio, RATE } from './lib/media.js';
import { peaksOf } from './strip.js';
import { KIT } from './kit.js';
import { Held } from './lib/core.js';

const SHELF = 'presets'; // a store this app had no use for: adding one means a new database version, which waits for ever while an older tab is open
const shelf = new Map(); // id: { id, kind: 'music' | 'fx', name, type, duration, peaks, at, blob }
export const sounds = kind => [...shelf.values()].filter(s => s.kind === kind).sort((a, b) => b.at - a.at);
export const soundOf = id => shelf.get(id) || fetched.get(id);

/** The effects that come with the app; their files are fetched when first heard or used. */
export const kit = Object.entries(KIT).flatMap(([group, list]) => list.map(([file, name, duration, hit, vol]) => ({ id: 'kit:' + file, kind: 'fx', type: 'audio/wav', group, name, duration, hit, vol, url: `sfx/${file}.wav` })));
const byId = new Map(kit.map(k => [k.id, k])), fetched = new Map();
export const kitOf = id => byId.get(id);
export async function fetchKit(id) {
  const k = byId.get(id);
  if (!k || fetched.has(id)) return;
  const answer = await fetch(k.url).catch(() => null);
  if (!answer?.ok) throw new Error('không tải được tiếng này, hãy kiểm tra mạng.');
  const data = await answer.arrayBuffer(); // a 16-bit mono WAV with a header of 44 bytes
  fetched.set(id, { ...k, peaks: peaksOf(Float32Array.from(new Int16Array(data, 44), v => v / 32768), 48000), blob: new Blob([data], { type: k.type }) });
}

export async function loadSounds() { for (const s of await store.all(SHELF)) if (s?.blob && s.kind) shelf.set(s.id, s); }

/** Adds files to a group. Resolves to a message about anything that went wrong. */
export async function importSounds(files, kind) {
  const notes = [];
  for (const file of files) {
    try {
      const { duration } = await probe(file), samples = await extractAudio(file);
      const blob = file instanceof Held ? new Blob([await file.blob()], { type: file.type }) : file; // the library keeps its own copy
      const s = { id: `${kind}:${file.name}:${file.size}`, kind, name: file.name, type: file.type, duration, peaks: peaksOf(samples, RATE), at: Date.now(), blob };
      shelf.set(s.id, s);
      await store.put(SHELF, s.id, s).catch(() => notes.push(`Máy không đủ chỗ để lưu ${file.name}, chỉ dùng được lần này.`));
    } catch { notes.push(`${file.name} không phải file âm thanh dùng được.`); }
  }
  store.persist();
  return notes.join(' ');
}
/** Projects that used it keep their own copy. */
export async function removeSound(id) { await store.del(SHELF, id); shelf.delete(id); }
