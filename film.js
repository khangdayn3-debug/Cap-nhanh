// The iPhone app plays and writes the edit itself, with its video chips. This side hands it the plan and keeps the clock for the captions.
import { call, on as hear, held, pathOf } from './lib/core.js';
import { bake } from './captions.js';

/** The edit with the places of its files. */
async function planOf({ shots, sounds, length }, fileOf) {
  const place = async s => ({ ...s, path: s.gap ? undefined : await pathOf(fileOf(s.media)) });
  return { length, main: await pathOf(fileOf()), shots: await Promise.all(shots.map(place)), sounds: await Promise.all(sounds.map(place)) };
}

/** Same as makePlayer() in player.js. The picture lies under the page; `video`, the element of the browser, stays empty. */
export function makeFilm(video, fileOf, on) {
  const stage = video.closest('#stage');
  let edit = null, look = null, known = '', colors = null, colored = '', keys = [], keyed = '[]', turn = 0, waiting = 0, now = 0, going = false, clock = 0; // clock: when `now` was told, 0 until the film runs
  video.hidden = true;
  const time = () => edit && going && clock ? Math.min(edit.length, now + (performance.now() - clock) / 1000) : now;

  let spot = '';
  function place() {
    const r = stage.getBoundingClientRect(), about = { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }, next = JSON.stringify(about);
    if (next !== spot) { spot = next; call('place', about).catch(() => {}); }
  }
  new ResizeObserver(place).observe(stage);
  new ResizeObserver(place).observe(document.body);

  async function send() {
    waiting = 0;
    if (!edit || !look) return;
    const mine = ++turn;
    const at = now = time(); clock = 0;
    try {
      const plan = { ...await planOf(edit, fileOf), ...look, grade: colors, keys };
      if (mine !== turn || !await call('load', { plan, t: at, play: going }) || mine !== turn) return;
      if (!going && now !== at) call('seek', { t: now }).catch(() => {}); // moved on while the film was being built
      place(); on.ready(); on.draw();
    } catch (e) { if (mine === turn) { if (going) { going = false; on.pause(); } on.error(undefined); } }
  }
  const soon = () => { waiting ||= setTimeout(send); };
  function loop() { if (!going) return; on.draw(); requestAnimationFrame(loop); }
  hear('tick', t => { if (going && !waiting && (!clock || Math.abs(time() - t) > 0.03)) { now = t; clock = performance.now(); } });
  hear('stopped', t => { if (!going) return; going = false; now = Math.min(t, edit.length); clock = 0; on.pause(); });

  return {
    get time() { return time(); },
    get paused() { return !going; },
    get length() { return edit?.length || 0; },
    picture: null, // never comes into the page: see grab()
    play() {
      if (going || !edit) return;
      if (now >= edit.length - 0.05) now = 0;
      going = true; clock = 0;
      on.play();
      if (!waiting) call('play', { t: now }).catch(() => {});
      loop();
    },
    pause() {
      if (!going) return;
      now = time(); going = false; clock = 0;
      const at = now;
      call('pause').then(({ t }) => { if (!going && now === at) { now = Math.min(t, edit?.length ?? t); on.draw(); } }).catch(() => {});
      on.pause();
    },
    seek(t) {
      this.pause();
      now = Math.max(0, Math.min(this.length, t));
      call('seek', { t: now }).catch(() => {});
      on.draw();
    },
    load(next) { edit = next; now = Math.min(time(), edit.length); clock = 0; soon(); },
    /** The colour adjustments; changing them does not build the film anew. */
    grade(next) { const text = JSON.stringify(next); if (text !== colored) { colored = text; colors = next; call('grade', { grade: next }).then(() => on.draw(), () => {}); } },
    /** The keyframes of the zoom; like the colours they do not build the film anew. */
    zooms(next) { const text = JSON.stringify(next); if (text !== keyed) { keyed = text; keys = next; call('zooms', { keys: next }).then(() => on.draw(), () => {}); } },
    /** The colour of the picture before any adjustment at a place, in parts of the frame. */
    taste: (x, y) => call('taste', { x, y }),
    /** The address of the picture on show, before the adjustments and without captions. */
    still: () => call('grab', { w: 300, kind: 'plain' }),
    /** The picture on show without captions, its values untouched, for the scopes; `before` the adjustments or after. */
    async values(before) {
      const url = await call('grab', { w: 256, step: 1, ...(before && { kind: 'plain' }) });
      if (!url) return null;
      const img = new Image(); img.src = url; await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height);
    },
    /** The picture on show with its adjustments, without the captions of the page: { t, url }, or null. Waits until the phone shows what the clock says. */
    async frame() {
      for (let i = 0; i < 60; i++) {
        const t = now, url = waiting ? null : await call('grab', { w: Math.min(1080, look?.width || 1080), t });
        if (url && t === now) return { t, url };
        await new Promise(r => setTimeout(r, 150));
      }
      return null;
    },
    /** The path of what is in the window `w` now, through the film from one second to another. */
    async follow(w, from, to, told) {
      hear('following', told);
      return call('follow', { plan: { ...await planOf(edit, fileOf), ...look, keys, screens: [] }, t: time(), from, to, x: w.x, y: w.y, w: w.shape === 'round' || w.shape === 'box' ? w.w / 100 : 0.3, h: w.shape === 'round' || w.shape === 'box' ? w.h / 100 : 0.2 });
    },
    /** The size of the frame, the moves of the camera and the captions that stand behind the speaker. */
    dress(next) { const text = JSON.stringify(next); if (text !== known) { known = text; look = next; soon(); } },
    reset() { this.pause(); turn++; edit = null; now = 0; keys = []; keyed = '[]'; call('clear').catch(() => {}); },
    /** The frame on show as a small picture, without captions. */
    async grab() {
      const url = await call('grab', { w: 264 }).catch(() => null);
      if (!url) return null;
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    }
  };
}

/** The captions as pictures, some at a time, so that the page stays alive. */
export async function bakeAll(cues, size, look, each, signal) {
  for (const [i, cue] of cues.entries()) {
    signal?.throwIfAborted();
    await each(bake(cue, size.width, size.height, look), i);
    await new Promise(r => setTimeout(r));
  }
}
/** Writes the finished video. Resolves to its file, or null when `signal` stopped it. */
export async function shoot({ edit, fileOf, size, moves, keys, grade, cues, look, name, onProgress, signal }) {
  const stop = () => { call('stop').catch(() => {}); };
  try {
    const plan = { ...await planOf(edit, fileOf), ...size, moves, keys, grade };
    await call('begin');
    await bakeAll(cues, size, look, (screen, i) => { onProgress(0.15 * (i + 1) / cues.length); return call('screen', { screen }); }, signal);
    signal.addEventListener('abort', stop);
    hear('exporting', p => onProgress(0.15 + 0.85 * p));
    return held(await call('export', { plan, name }));
  } catch (e) { if (signal.aborted) return null; throw e; } finally { signal.removeEventListener('abort', stop); }
}
export const pick = async kind => held(await call('pick', { kind }));
export const pickSounds = async () => (await call('pick', { kind: 'sound' })).map(held);
export const keep = file => call('save', { path: file.path });
export const share = file => call('share', { path: file.path });
/** Words or pictures (addresses of JPEGs) for the clipboard, by way of the app: the page may not write there. */
const filed = url => call('append', { name: 'khung.jpg', type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }).then(({ path }) => path);
export const copy = async ({ text, pictures = [] }) => call('copy', text ? { text } : { paths: await Promise.all(pictures.map(filed)) });
export const keepPictures = async pictures => { for (const url of pictures) await call('save', { path: await filed(url) }); };
/** A small file made by the page, under its own name. */
export const give = async file => call('share', { path: await pathOf(file), name: file.name });
