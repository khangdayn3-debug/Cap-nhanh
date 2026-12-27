// The user's own fonts: kept on the phone and offered next to the built-in faces.
import * as store from './lib/store.js';
import { FACES } from './story.js';

const own = id => id.startsWith('user:');
export const library = () => Object.entries(FACES).filter(([id]) => own(id));

let count = 0;
async function add(id, buffer) {
  const family = 'UserFont' + count++;
  document.fonts.add(await new FontFace(family, buffer).load());
  const ctx = document.createElement('canvas').getContext('2d');
  const measure = (text, spare = 'serif') => { ctx.font = `100px "${family}", ${spare}`; return ctx.measureText(text); };
  const tall = ['x', 'H'].map(c => measure(c).actualBoundingBoxAscent / 100);
  FACES[id] = {
    name: id.slice(5).replace(/\.\w+$/, '').replace(/[-_]+/g, ' '), font: '400', family, track: 0, tall,
    size: Math.max(0.6, Math.min(2, 0.53 / tall[0])) || 1, // small letters as tall as those of the built-in sans
    lacking: [...'ệữơđ'].some(c => measure(c).width !== measure(c, 'monospace').width) // a missing letter comes from the spare font
  };
}

export async function loadFonts() {
  for (const { id, buffer } of await store.all('fonts')) await add(id, buffer).catch(() => {}); // an unreadable one is just not offered
}

/** Adds font files to the library. Resolves to the ids added and a message about anything that went wrong. */
export async function importFonts(files) {
  const added = [], notes = [];
  for (const file of files) {
    const id = 'user:' + file.name;
    try {
      const buffer = await file.arrayBuffer();
      await add(id, buffer);
      added.push(id);
      if (FACES[id].lacking) notes.push(`${file.name} thiếu dấu tiếng Việt, chữ có dấu sẽ hiện bằng font khác.`);
      await store.put('fonts', id, { id, buffer }).catch(() => notes.push(`Không lưu được ${file.name}, chỉ dùng được lần này.`));
    } catch { notes.push(`${file.name} không phải file font dùng được.`); }
  }
  store.persist();
  return { added, note: notes.join(' ') };
}

export async function removeFont(id) {
  await store.del('fonts', id);
  delete FACES[id];
}
