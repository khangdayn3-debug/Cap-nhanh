// Past work, kept on this phone: the words and the look in "projects", the video itself in "videos", both under the same id.
import * as store from './lib/store.js';

export const idOf = file => `${file.name}:${file.size}`; // choosing the same video again finds its project
export const find = id => store.get('projects', id);
export const save = project => store.put('projects', project.id, project);
export const videoOf = ({ id }) => store.get('videos', id);
/** Keeps a copy of the video, once unless it is a replacement. Rejects when the phone has no room for it. */
export async function saveVideo(id, file, replace) {
  if (!replace && (await store.keys('videos')).includes(id)) return;
  await store.put('videos', id, file);
  store.persist();
}
/** Pictures and sounds added on the timeline lie next to the video, under <project>/<name>. */
const added = async id => (await store.keys('videos')).filter(k => String(k).startsWith(id + '/'));
export async function saveMedia(id, name, blob) { await store.put('videos', `${id}/${name}`, blob); store.persist(); }
export const mediaOf = (id, name) => store.get('videos', `${id}/${name}`);
/** Drops what the project no longer uses. */
export async function tidyMedia(id, used) { for (const k of await added(id)) if (!used.has(k.slice(id.length + 1))) await store.del('videos', k); }
export async function remove({ id }) {
  await tidyMedia(id, new Set());
  await store.del('videos', id); await store.del('projects', id);
}

/** Newest first; `video` tells whether the video is here too. */
export async function list() {
  const [projects, videos] = await Promise.all([store.all('projects'), store.keys('videos')]);
  return projects.filter(p => p.words?.length).sort((a, b) => b.at - a.at).map(p => ({ project: p, video: videos.includes(p.id) }));
}

/** Phones name videos IMG_1234: the first words say more. */
export const titleOf = ({ words, name }) => words.slice(0, 10).map(w => w.text).join(' ') + (words.length > 10 ? '…' : '') || name;

/** A project from the time when only the words were kept, under words:<name>:<size>. */
export function fromOld(key, words) {
  const id = key.slice('words:'.length), cut = id.lastIndexOf(':');
  return { id, name: id.slice(0, cut), size: +id.slice(cut + 1), duration: words.at(-1).end, words, at: 0 };
}
export async function adoptOld() {
  for (const key of Object.keys(localStorage).filter(k => k.startsWith('words:'))) {
    let words = null;
    try { words = JSON.parse(localStorage.getItem(key)); } catch { /* unreadable: dropped below */ }
    if (words?.length) {
      const old = fromOld(key, words);
      if (!await find(old.id)) await save(old);
    }
    localStorage.removeItem(key);
  }
}
