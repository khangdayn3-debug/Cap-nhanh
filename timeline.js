// The edit: which part of which file plays when. Plain data kept with the project. The words keep the times of the first
// video for good; onTimeline() tells when they are heard after cutting, so a cut can always be undone or pulled back open.
//   main:  [{ from, to, media?, still?, vol? }]  one after the other; without `media` it is the project's own video;
//          { gap: true, from: 0, to } is an empty stretch
//          enter: { kind, secs, quiet }  the transition from the piece before it, half of it on either side of the cut; takes no time, see transitions.js
//   free:  the magnet is off: pieces of the main track stay where they are and can stand apart
//   over:  [{ at, from, to, media, still?, vol }]  pictures that cover the main one
//   voice: null while the sound follows the main track, else [{ at, from, to }] on its own
//   music: [{ at, from, to, media, vol }]
//          rise, fall: seconds in which it swells at its beginning and dies away at its end; blend: seconds in which the piece before goes on under it, fading out
//   fx:    [{ at, from, to, media, vol }]  sound effects
//          auto: laid by chime() for the word said at that second of the video; own: since then moved by hand
//   rung:  { auto: [by, media, at, from, to] } of all that chime() has laid, so that what was deleted stays away
//   main[i].nodes, over[i].nodes: [{ color, off }]  the colour nodes of a clip, applied to it one after the other (color.js); one that is `off` is skipped;
//   adjust: [{ at, from: 0, to, still: true, row, color }]  layers of colour adjustments over everything below them (not offered in this version);
//          a piece of main or over may carry `color` of its own
//          keys: [{ t, zoom }] on a piece of main: keyframes of the zoom, at times of its file, so they go where the clip goes
//   mute:  the sound of every clip is off; music, effects and a voice on its own track are not
import { KINDS } from './transitions.js';
const SHORT = 0.2, LONG = 60, LAYER = 36000; // seconds: the shortest piece, the longest photo, the longest layer
const len = p => p.to - p.from, end = p => p.at + len(p), near = 1e-3;

export const fresh = duration => ({ main: [{ from: 0, to: duration }], over: [], voice: null, music: [], fx: [], adjust: [], loud: 1 });
/** Nothing edited yet: the video plays and exports as it is. */
export const untouched = (edit, duration) => edit.main.length === 1 && !edit.main[0].media && edit.main[0].from === 0 && edit.main[0].to === duration &&
  !edit.over.length && !edit.voice && !edit.music.length && !edit.fx.length && !edit.adjust?.length && !edit.main[0].nodes?.length && !edit.main[0].off && edit.loud === 1 && !edit.mute;

/** Every track with the place of its pieces, and how long the whole lasts. */
export function lanes(edit) {
  let at = 0;
  const main = edit.main.map(p => { const q = { ...p, at }; at += len(p); return q; });
  const voice = edit.voice || main.filter(p => !p.media && !p.gap);
  return { main, over: edit.over, voice, music: edit.music, fx: edit.fx, adjust: edit.adjust || [], shown: at, length: Math.max(at, ...edit.voice?.map(end) || []) }; // the voice may outlast the picture
}
const follows = (a, b) => a && a.media === b.media && !a.gap === !b.gap && Math.abs(a.start + (b.from - a.from) - b.start) < near && Math.abs(a.end - b.start) < near && !b.enter;
/** Joins what plays on without a jump: a cut with nothing taken out is not seen or heard. */
const joined = list => list.reduce((out, s) => { const o = out.at(-1); if (follows(o, s) && o.loud === s.loud && !o.fall && !s.rise) Object.assign(o, { end: s.end }, s.fall && { fall: s.fall }); else out.push(s); return out; }, []);

/** What is on screen from beginning to end: [{ start, end, media, from, still, gap, enter: { kind, half } }]. */
export function shots(edit) {
  const { main, over, shown, length } = lanes(edit), out = [];
  const put = (p, a, b, enter) => { if (b - a > near) out.push({ start: a, end: b, media: p.media, from: p.still ? 0 : p.from + a - p.at, still: p.still, gap: p.gap, ...(enter && { enter }) }); };
  const base = [...main.map(p => p.off ? { ...p, gap: true, media: undefined } : p), { at: shown, from: 0, to: length - shown, gap: true }], under = (a, b) => base.forEach(p => put(p, Math.max(a, p.at), Math.min(b, end(p)), p.at >= a - near && !p.gap && out.length && !out.at(-1).gap && p.enter));
  let t = 0;
  for (const o of over.filter(o => !o.off)) {
    const a = Math.max(t, o.at), b = Math.min(length, end(o));
    if (b <= a) continue;
    under(t, a); put(o, a, b); t = b;
  }
  under(t, length);
  const list = joined(out), long = s => s.end - s.start;
  return list.map((s, i) => s.enter ? { ...s, enter: { ...s.enter, half: Math.min(s.enter.secs, long(s), long(list[i - 1])) / 2 } } : s); // a short piece leaves room for the transition at its other end
}
/** Where colours are changed, in the order of applying: [{ start, end, color }], first those of the clips, then the layers from the lowest row up. */
export function grades(edit) {
  const { main, over, adjust, length } = lanes(edit), out = [];
  const put = (start, stop, colors) => { if (Math.min(stop, length) - start > near) for (const color of colors) if (color) out.push({ start, end: Math.min(stop, length), color }); };
  const on = p => p.off ? [] : (p.nodes || []).filter(n => !n.off).map(n => n.color);
  for (const p of main) { // under a picture that covers it, the colour of the clip is not seen
    let t = p.at;
    const colors = on(p);
    for (const o of over) if (!o.off && end(o) > t && o.at < end(p)) { put(t, o.at, colors); t = end(o); }
    put(t, end(p), colors);
  }
  for (const o of over) if (!o.off) put(o.at, end(o), on(o));
  for (const l of [...adjust].sort((a, b) => a.row - b.row)) if (!l.off) put(l.at, end(l), [l.color]);
  return out;
}
/** What an adjustment is limited to: a drawn mask, the person, the background behind them, or nothing. */
export const kindOf = c => c?.window ? 'window' : c?.part || (c?.ground ? 'back' : '');
/** The clip whose nodes are worked on: the chosen one, else the one seen at t (a picture laid over covers the main one). */
export function nodeClip(edit, sel, t) {
  let lane = sel?.lane, i = sel?.i;
  if (lane !== 'main' && lane !== 'over') {
    const all = lanes(edit), inside = p => !p.gap && t >= p.at - 0.001 && t < p.at + len(p);
    i = all.over.findLastIndex(p => !p.off && inside(p)); lane = 'over';
    if (i < 0) { lane = 'main'; i = all.main.findIndex(inside); if (i < 0 && t >= all.shown - 0.001) i = all.main.findLastIndex(p => !p.gap); }
  }
  const p = edit[lane]?.[i];
  return p && !p.gap ? { lane, i, p } : null;
}
/** Puts every layer in the lowest row where it covers no other one; a layer keeps its row when it can. `first`: the one that was just moved. */
export function stack(edit, first) {
  const placed = [], meets = (a, b) => a.at < end(b) - near && b.at < end(a) - near;
  for (const l of [...edit.adjust || []].sort((a, b) => (b === first) - (a === first) || a.row - b.row)) {
    const taken = row => placed.some(o => o.row === row && meets(o, l));
    if (l.row === undefined || taken(l.row)) for (l.row = 0; taken(l.row);) l.row++;
    placed.push(l);
  }
}
/** A new layer from t to the end of the video (or for `long` seconds). Returns the piece. */
export function addLayer(edit, t, long, color = {}) {
  edit.adjust ??= [];
  const layer = { at: Math.max(0, t), from: 0, to: Math.max(SHORT, long), still: true, color };
  edit.adjust.push(layer);
  stack(edit);
  return { lane: 'adjust', i: edit.adjust.indexOf(layer) };
}
/** A copy of a piece: a clip right after itself, a loose piece in the next free place (a layer in the row above). */
export function duplicate(edit, { lane, i }) {
  const p = edit[lane][i], { at } = lanes(edit)[lane][i], copy = structuredClone(p);
  delete copy.enter; delete copy.auto; delete copy.own;
  if (lane === 'main') {
    if (!p.media) return null; // the voice would be heard twice, and its words stand there twice
    return insert(edit, at + len(p), copy);
  }
  if (lane === 'adjust') { delete copy.row; edit.adjust.push(copy); stack(edit); return { lane, i: edit.adjust.length - 1 }; }
  if (lane === 'voice') return null;
  return lay(edit, lane, at + len(p), (({ at, ...rest }) => rest)(copy));
}
/** Moments to snap to: the ends of every piece except `not`, the beginning and `more`. */
export function edges(edit, not = [], more = []) {
  const all = lanes(edit);
  return [0, ...more, ...['main', 'over', 'music', 'adjust', 'voice'].flatMap(lane => all[lane].filter((p, i) => !p.gap && !not.some(s => s.lane === lane && s.i === i)).flatMap(p => [p.at, end(p)]))];
}
/** d changed so that one of `ends` moved by d meets one of `marks`, if it comes within `reach`. Returns [d, the mark or null]. */
export function snap(ends, d, marks, reach) {
  let best = reach, out = [d, null];
  for (const e of ends) for (const m of marks) if (Math.abs(m - e - d) < best) { best = Math.abs(m - e - d); out = [m - e, m]; }
  return out;
}
/** The pieces of the main track, by number, that another one stands right before: there a transition can be. */
export const cuts = ({ main }) => main.flatMap((p, i) => i && !p.gap && !main[i - 1].gap ? [i] : []);
/** Sets the transition into these pieces, or takes it away when there is no kind. */
export function cross(edit, list, kind, secs, quiet) { for (const i of list) if (kind) edit.main[i].enter = { kind, secs, ...(quiet && { quiet }) }; else delete edit.main[i].enter; }
/** The pieces of music, by number, that begin where another one ends: there the two can blend. */
export const joints = ({ music }) => music.flatMap((p, i) => { const o = music[i - 1]; return o && Math.abs(end(o) - p.at) < 0.05 ? [i] : []; });
/** Whether piece i of the music just goes on with the song before it, which was only cut there: blending them is not heard. */
export const seam = ({ music }, i) => music[i - 1].media === music[i].media && Math.abs(music[i - 1].to - music[i].from) < near;
/** Lets the piece of music before piece i go on under it for some seconds. What its file no longer has is taken by starting piece i earlier. `long(media)` is the length of a file. */
export function blend(edit, i, secs, long) {
  const o = edit.music[i - 1], p = edit.music[i], most = Math.min(secs, len(p)), more = Math.max(0, long(o.media) - o.to), lack = Math.min(Math.max(0, most - more), len(o) / 2);
  if (!secs) { delete p.blend; return; }
  o.to -= lack; p.at -= lack; p.to += Math.max(0, Math.min(lack, long(p.media) - p.to));
  p.blend = Math.min(most, more + lack);
}
/** What is heard: [{ start, end, media, from, loud, rise?, fall? }]. */
export function sounds(edit) {
  const { main, over, voice, music, fx, length } = lanes(edit);
  const of = (list, loud) => joined(list.filter(p => !p.still && !p.off).map(p => ({ start: p.at, end: Math.min(length, end(p)), media: p.media, from: p.from, loud: loud ?? p.vol })));
  const clips = edit.mute ? [] : [...of(main.filter(p => p.media)), ...of(over)];
  const all = joints(edit), meet = all.filter(i => !seam(edit, i)), whole = i => all.includes(i) && !meet.includes(i) && music[i].blend, tune = joined(music.map((p, i) => {
    const into = meet.includes(i) && Math.min(p.blend || 0, len(p)), on = meet.includes(i + 1) && Math.min(music[i + 1].blend || 0, len(music[i + 1]));
    const stop = Math.min(length, end(p) + (on || 0)), rise = into || !whole(i) && p.rise, fall = on ? stop - end(p) : !whole(i + 1) && p.fall;
    return { start: p.at, end: stop, media: p.media, from: p.from, loud: p.off ? 0 : p.vol, ...(rise > 0 && { rise }), ...(fall > 0 && { fall }) };
  }));
  const swishes = shots(edit).flatMap(({ start, enter }) => { // every transition brings its own
    const { sound, at } = KINDS[enter?.kind] || {};
    if (!sound || enter.quiet) return [];
    const t = start + (2 * at - 1) * enter.half - sound.hit, from = Math.max(0, -t);
    return [{ start: t + from, end: Math.min(length, t + sound.long), media: sound.media, from, loud: 1 }];
  });
  return [...(edit.mute && !edit.voice ? [] : of(voice, edit.loud)), ...clips, ...tune, ...of(fx), ...swishes].filter(s => s.loud > 0 && s.end - s.start > near);
}

/* ---------- captions ---------- */
/** Copies of the words that are still heard, in the order and at the time they are heard now; `of` is the word itself. */
export function onTimeline(words, edit) {
  const { voice } = lanes(edit), heard = new Map(voice.map(p => [p, []])), out = [];
  let b = false, br = false, before = null;
  for (const w of words) {
    const middle = (w.start + w.end) / 2, p = voice.find(p => middle >= p.from && middle < p.to);
    b ||= !!w.b; br ||= !!w.br; // a caption whose first word was cut out still starts anew
    if (!p) continue;
    heard.get(p).push({ ...w, b, br, of: w });
    b = br = false;
  }
  const spoken = voice.filter(p => heard.get(p).length), order = [...spoken].sort((a, b) => a.from - b.from);
  for (const p of spoken) {
    const place = t => p.at + Math.max(p.from, Math.min(p.to, t)) - p.from, ws = heard.get(p);
    if (before && (p.at - end(before) > 0.6 || order.indexOf(p) !== order.indexOf(before) + 1)) ws[0].b = ws[0].br = true; // no caption hangs over what was put in between, or joins words from two places
    before = p;
    for (const w of ws) {
      const start = Math.max(out.at(-1)?.start ?? 0, place(w.start));
      out.push({ ...w, start, end: Math.max(start + 0.01, place(w.end)) });
    }
  }
  return out;
}
/** Captions made by `make`, holding the words themselves; `starts` has the moments they are said. */
export function cuesOn(words, edit, make) {
  const placed = onTimeline(words, edit), own = ws => ws.map(w => w.of);
  if (!placed.length) return [];
  placed[0].b = placed[0].br = true;
  return make(placed).map(c => ({ ...c, starts: c.words.map(w => w.start), words: own(c.words), ...(c.parts && { parts: c.parts.map(own) }) }));
}
/** Moves a word that would fall into a part cut out of the video to the nearest moment that is left. */
export function hearable(w, edit) {
  const { voice } = lanes(edit), middle = (w.start + w.end) / 2, off = p => Math.max(p.from - middle, middle - p.to, 0);
  if (!voice.length || voice.some(p => middle >= p.from && middle < p.to)) return;
  const p = voice.reduce((a, b) => off(b) < off(a) ? b : a), late = middle >= p.to;
  w.start = late ? p.to - 0.1 : p.from; w.end = w.start + 0.1;
}
/** Heads found every `step` seconds of the video, for the same steps of the timeline; 1 (nobody) on other pictures. */
export function headsOn(heads, edit, step) {
  const list = shots(edit);
  return Array.from({ length: Math.ceil(lanes(edit).length / step) + 1 }, (_, i) => {
    const t = i * step, s = list.find(s => t >= s.start && t < s.end);
    return !s || s.media || s.gap ? 1 : heads[Math.round((s.from + t - s.start) / step)] ?? 1;
  });
}

/* ---------- keyframes of the zoom ---------- */
/** The value at t on the straight lines through [[t, v]], held beyond both ends; 1 without points. */
export function ramp(points, t) {
  const i = points.findIndex(p => p[0] > t);
  if (i < 0) return points.at(-1)?.[1] ?? 1;
  if (!i) return points[0][1];
  const [a, x] = points[i - 1], [b, y] = points[i];
  return x + (y - x) * (t - a) / (b - a);
}
/** How far piece p is zoomed in at second t of its file. */
export const zoomOf = (p, t) => ramp((p.keys || []).map(k => [k.t, k.zoom]), t);
/** The zoom over the whole edit as [[seconds, zoom]], empty when there is no keyframe. */
export function zooms(edit) {
  const { main } = lanes(edit);
  if (!main.some(p => p.keys?.length)) return [];
  return main.flatMap(p => [[p.at, zoomOf(p, p.from)], ...(p.keys || []).filter(k => k.t > p.from + near && k.t < p.to - near).map(k => [p.at + k.t - p.from, k.zoom]), [end(p) - near, zoomOf(p, p.to)]]);
}
/** The clip under t and the time of its file there: { i, t }, or null over an empty stretch. */
export function clipAt(edit, t) {
  const { main, shown } = lanes(edit), i = main.findIndex(p => t >= p.at - near && (t < end(p) - near || end(p) >= shown - near && t <= shown + near));
  return i < 0 || main[i].gap ? null : { i, t: main[i].from + Math.max(0, t - main[i].at) };
}
/** The keyframe of the clip under t that is within a tenth of a second, or undefined. */
export function keyAt(edit, t) { const c = clipAt(edit, t); return c && edit.main[c.i].keys?.find(k => Math.abs(k.t - c.t) < 0.1); }
/** Keyframes that can be seen, as moments of the edit. */
export const keyTimes = edit => lanes(edit).main.flatMap(p => (p.keys || []).filter(k => k.t >= p.from - near && k.t <= p.to + near).map(k => p.at + k.t - p.from));
/** Sets how far the picture is zoomed in at t, in the keyframe that is there or a new one. The list is written anew: halves of a cut clip share it. */
export function setKey(edit, t, zoom) {
  const c = clipAt(edit, t);
  if (!c) return false;
  const p = edit.main[c.i], old = keyAt(edit, t);
  p.keys = [...(p.keys || []).filter(k => k !== old), { t: old?.t ?? c.t, zoom }].sort((a, b) => a.t - b.t);
  return true;
}
export function dropKey(edit, t) {
  const old = keyAt(edit, t);
  if (!old) return false;
  const p = edit.main[clipAt(edit, t).i];
  p.keys = p.keys.filter(k => k !== old);
  if (!p.keys.length) delete p.keys;
  return true;
}

/* ---------- changes ---------- */
// `sel` is a piece: { lane: 'main' | 'over' | 'voice' | 'music' | 'fx', i }. Pictures laid over the video and effects stay with the words they
// go with: they move when the voice does. Music stays where it is.
const sort = list => list.sort((a, b) => a.at - b.at);
function closeUp(edit, a, b) {
  if (edit.voice) return;
  for (const lane of [edit.over, edit.fx]) {
    let free = 0;
    for (const o of sort(lane)) {
      o.at = Math.max(free, o.at >= b ? o.at - (b - a) : Math.min(o.at, a));
      free = end(o);
    }
  }
}
function makeRoom(edit, a, d) { if (!edit.voice) for (const o of [...edit.over, ...edit.fx]) if (o.at >= a - near) o.at += d; }
const halves = ({ rise, fall, blend, enter, ...p }, t) => [{ ...p, ...(enter && { enter }), ...(rise && { rise }), ...(blend && { blend }), to: p.from + t }, { ...p, ...(fall && { fall }), ...(p.at !== undefined && { at: p.at + t }), from: p.from + t }];

/** The pieces of the main track with their places: [{ p, at }]. */
const stand = edit => lanes(edit).main.map(({ at }, i) => ({ p: edit.main[i], at })).filter(s => !s.p.gap);
/** Sets the main track from such a list, with gaps where nothing is. */
function spread(edit, list) {
  let t = 0;
  edit.main = list.sort((a, b) => a.at - b.at).flatMap(({ p, at }) => {
    const hole = at - t > near ? [{ gap: true, from: 0, to: at - t }] : [];
    t = Math.max(t, at) + len(p);
    return [...hole, p];
  });
}
/** Runs a change that moves pieces of the main track; pictures laid over them and effects go along, except those in `not`. */
function along(edit, fn, not = []) {
  const { main } = lanes(edit), held = edit.voice ? [] : [...edit.over, ...edit.fx].filter(o => !not.includes(o)).flatMap(o => {
    const i = main.findIndex(p => !p.gap && o.at >= p.at - near && o.at < end(p) - near);
    return i < 0 ? [] : [{ o, p: edit.main[i], off: o.at - main[i].at }];
  });
  fn();
  const now = lanes(edit).main;
  for (const { o, p, off } of held) o.at = now[edit.main.indexOf(p)].at + off;
  for (const lane of [edit.over, edit.fx]) { let free = 0; for (const o of sort(lane)) { o.at = Math.max(free, o.at); free = end(o); } }
}
/** Turns the magnet on, which closes all gaps, or off. */
export function magnet(edit, on) {
  if (!on) { edit.free = true; return; }
  delete edit.free;
  along(edit, () => { edit.main = edit.main.filter(p => !p.gap); });
}
/** Where piece i of the main track goes when the finger lets go at t, `ease` seconds into a neighbour being enough to pass it. */
export function slot(edit, i, t, ease) {
  let to = i;
  lanes(edit).main.forEach((p, k) => {
    const into = Math.min(len(p) / 2, ease);
    if (k > i && t > p.at + into) to = k;
    if (k < to && k < i && t < end(p) - into) to = k;
  });
  return to;
}
export function reorder(edit, i, to) {
  along(edit, () => edit.main.splice(to, 0, ...edit.main.splice(i, 1)));
  return { lane: 'main', i: to };
}

/** Cuts the piece under t in two: on the track of `sel`, or the main one. Returns the second half, or null when there is nothing to cut. */
export function cut(edit, t, sel) {
  for (const lane of new Set([sel?.lane, 'main'])) {
    const i = lanes(edit)[lane]?.findIndex(p => !p.gap && t - p.at >= SHORT && end(p) - t >= SHORT) ?? -1;
    if (i < 0 || !edit[lane]) continue;
    edit[lane].splice(i, 1, ...halves(edit[lane][i], t - lanes(edit)[lane][i].at));
    return { lane, i: i + 1 };
  }
  return null;
}
/** False for the last piece of the main track: something has to stay. */
export function remove(edit, { lane, i }) {
  const p = lanes(edit)[lane][i];
  if (lane === 'main') {
    const list = stand(edit);
    if (list.length < 2) return false;
    if (edit.free) { spread(edit, list.filter(s => s.p !== edit.main[i])); return true; }
  }
  edit[lane].splice(i, 1);
  if (lane === 'adjust') stack(edit);
  if (lane === 'main') closeUp(edit, p.at, end(p));
  return true;
}
/** Takes several pieces out; false when one had to stay. The main track goes last, as it moves the pictures laid over it. */
export const clear = (edit, sels) => [...sels].sort((a, b) => (a.lane === 'main') - (b.lane === 'main') || b.i - a.i).map(s => remove(edit, s)).every(Boolean);
/** How far, in seconds, the left or right end of a piece can be pulled: [least, most]. `duration` is that of its file. */
export function reach(edit, { lane, i }, side, duration) {
  if (lane === 'adjust') { // layers of other rows are not in its way
    const p = edit.adjust[i], row = edit.adjust.filter(q => q !== p && q.row === p.row), before = Math.max(0, ...row.filter(q => end(q) <= p.at + near).map(end)), after = Math.min(Math.max(duration, end(p)), ...row.filter(q => q.at >= end(p) - near).map(q => q.at));
    return side === 'left' ? [before - p.at, len(p) - SHORT] : [SHORT - len(p), Math.max(0, after - end(p))];
  }
  const list = lanes(edit)[lane].filter(q => !q.gap), p = lanes(edit)[lane][i], k = list.findIndex(q => q.at === p.at), loose = lane !== 'main' || edit.free, left = side === 'left';
  const file = left ? p.from : duration - p.to; // what the file still has on that side
  let room = p.still ? LONG - len(p) : file;
  if (!p.media) { // the voice is never heard twice, or its words would be there twice
    for (const q of list) if (!q.media && q.at !== p.at) { if (left && q.to <= p.from + near) room = Math.min(room, p.from - q.to); if (!left && q.from >= p.to - near) room = Math.min(room, q.from - p.to); }
  }
  if (loose) room = Math.min(room, left ? p.at - (k ? end(list[k - 1]) : 0) : (list[k + 1]?.at ?? Infinity) - end(p));
  room = Math.max(0, room);
  return left ? [-room, Math.max(0, len(p) - SHORT)] : [-Math.max(0, len(p) - SHORT), room];
}
/** Pulls an end of a piece by d seconds, within reach(). Returns the piece, which may have another number now. */
export function trim(edit, { lane, i }, side, d) {
  const p = edit[lane][i], { at } = lanes(edit)[lane][i], was = at + len(p), left = side === 'left', list = lane === 'main' && edit.free && stand(edit);
  if (left && !p.still) p.from += d; else p.to += left ? -d : d;
  if (list) {
    if (left) list.find(s => s.p === p).at += d;
    spread(edit, list);
    return { lane, i: edit.main.indexOf(p) };
  }
  if (lane !== 'main') { if (left) p.at += d; return { lane, i }; }
  const more = left ? -d : d;
  if (more < 0) closeUp(edit, left ? at : was + more, left ? at - more : was); else makeRoom(edit, left ? at : was, more);
  return { lane, i };
}
/** How far pieces can be moved together without touching the others: of the loose tracks, and of the main one when the magnet is off. */
export function space(edit, sels) {
  const all = lanes(edit), along = (lane, i) => sels.some(s => s.lane === lane && s.i === i);
  return sels.reduce(([least, most], { lane, i }) => {
    if (lane === 'adjust') return [Math.max(least, -all.adjust[i].at), Math.min(most, Math.max(0, all.length - SHORT - all.adjust[i].at))]; // it goes to another row when it has to
    const list = all[lane], p = list[i], a = list.findLastIndex((q, k) => k < i && !q.gap), b = list.findIndex((q, k) => k > i && !q.gap);
    const left = along(lane, a) ? -Infinity : (a < 0 ? 0 : end(list[a])) - p.at;
    const right = along(lane, b) ? Infinity : b > 0 ? list[b].at - end(p) : lane === 'main' ? LONG : Math.max(0, all.length - SHORT - p.at);
    return [Math.max(least, left), Math.min(most, right)];
  }, [-Infinity, Infinity]);
}
/** Returns the pieces, which may have other numbers now. */
export function move(edit, sels, d) {
  const moved = sels.map(({ lane, i }) => ({ lane, p: edit[lane][i] })), own = moved.filter(s => s.lane === 'main').map(s => s.p);
  if (own.length) along(edit, () => spread(edit, stand(edit).map(({ p, at }) => ({ p, at: own.includes(p) ? at + d : at }))), moved.map(s => s.p));
  for (const { lane, p } of moved) if (lane !== 'main') p.at += d;
  for (const { lane, p } of moved) if (lane === 'adjust') stack(edit, p);
  return moved.map(({ lane, p }) => ({ lane, i: edit[lane].indexOf(p) }));
}

/** Puts a piece into the main track at t, or at the cut close by; everything after it, voice included, comes later. */
export function insert(edit, t, piece) {
  const { main, shown } = lanes(edit), edges = [...main.map(p => p.at), shown], close = edges.findIndex(e => Math.abs(e - t) < SHORT);
  let i = close;
  if (i < 0 && t > shown) i = edges.length - 1;
  if (i < 0) { i = main.findIndex(p => t < end(p)); edit.main.splice(i, 1, ...halves(edit.main[i], t - main[i].at)); i++; }
  if (i === edit.main.length) { edit.main.push(piece); return { lane: 'main', i }; } // at the end nothing comes later, and a voice that outlasts the picture goes on
  const a = lanes(edit).main[i]?.at ?? shown, hole = edit.main[i]?.gap ? Math.min(len(edit.main[i]), len(piece)) : 0, d = len(piece) - hole; // an empty stretch is filled first
  if (hole) { edit.main[i].to -= hole; if (len(edit.main[i]) < near) edit.main.splice(i, 1); }
  edit.main.splice(i, 0, piece);
  if (d < near) return { lane: 'main', i };
  for (const lane of ['over', 'voice']) {
    if (!edit[lane]) continue;
    edit[lane] = edit[lane].flatMap(p => p.at < a - near && end(p) > a + near ? halves(p, a - p.at) : [p]);
    for (const p of edit[lane]) if (p.at >= a - near) p.at += d;
  }
  for (const p of edit.fx) if (p.at >= a - near) p.at += d; // one that is sounding goes on
  return { lane: 'main', i };
}
/** Lays a piece on a loose track at t, or in the next free place, shortened to fit there. */
export function lay(edit, lane, t, piece, length = Infinity) {
  const spot = free(edit[lane], t);
  if (spot.at < length - 0.2) return put(edit, lane, spot, piece);
  edit[lane] = edit[lane].filter(o => { // all taken up to the end of the video: what is heard at t makes way there
    if (end(o) <= t || o.at >= t + 0.5) return true;
    o.to = o.from + t - o.at;
    return t - o.at >= 0.2;
  });
  return put(edit, lane, free(edit[lane], t), piece);
}
/**
 * Brings the sounds laid for the captions in line with `plan`, pieces from ring(): new ones come, those whose word is gone leave, the
 * others follow their word. What was deleted or changed by hand stays so, until another sound is asked for there (`by`). Next to a sound
 * the user laid only what they asked for is added. Returns whether anything changed.
 */
export function chime(edit, plan) {
  const had = edit.rung || {}, sign = p => [p.by, p.media, p.at, p.from, p.to], same = (a, b) => a.every((x, i) => x === b[i] || Math.abs(x - b[i]) < 2 * near), before = JSON.stringify([edit.fx, had]);
  const loud = media => edit.fx.find(p => p.auto !== undefined && p.media === media)?.vol, now = Object.fromEntries(plan.map(p => [p.auto, sign(p)])), kept = edit.fx.filter(p => p.auto === undefined), hand = [...kept];
  for (const p of plan) {
    const old = had[p.auto], own = old?.[0] === p.by ? edit.fx.filter(o => o.auto === p.auto) : null;
    if (!own) { if (!/^(auto$|~)/.test(p.by) || !hand.some(o => o.at < end(p) && end(o) > p.at)) kept.push({ ...p, vol: loud(p.media) ?? p.vol }); }
    else for (const o of own) kept.push(o.own || !same(sign(o), old) && !same(sign(o), sign(p)) && same(old, sign(p)) ? { ...o, own: true } : { ...p, vol: o.media === p.media ? o.vol : loud(p.media) ?? p.vol });
  }
  if (JSON.stringify([sort(kept), now]) === before) return false;
  edit.fx = kept; edit.rung = now;
  return true;
}
/** The first free moment from t on, and where the piece after it starts. */
function free(row, t) {
  let at = t, limit = Infinity;
  for (const o of sort(row)) {
    if (end(o) <= at + near) continue;
    if (o.at - at >= 0.5) { limit = o.at; break; }
    at = end(o);
  }
  return { at, limit };
}
function put(edit, lane, { at, limit }, piece) {
  const p = { ...piece, at, to: Math.min(piece.to, piece.from + limit - at) };
  sort(edit[lane]).push(p);
  sort(edit[lane]);
  return { lane, i: edit[lane].indexOf(p) };
}
/**
 * Puts another picture in place of a piece, for as long as the piece lasted or the new file does (`piece.to`, Infinity for a photo).
 * `keep`: what is said in the project's own video goes on over the new picture; else its sound and captions go with it.
 */
export function swap(edit, { lane, i }, piece, keep) {
  const p = lanes(edit)[lane][i], own = !p.media;
  if (own && keep) detach(edit);
  const spoken = own && edit.voice, long = Math.min(len(p), len(piece)), short = len(p) - long;
  const rest = spoken && lane === 'main' && short > near ? [{ from: p.from + long, to: p.to }] : []; // the old picture fills up what is missing, so what follows stays on the voice
  const vol = p.media && !p.still ? p.vol : lane === 'over' || spoken ? 0 : 1;
  edit[lane].splice(i, 1, { ...piece, to: piece.from + long, vol, ...(lane !== 'main' && { at: p.at }), ...(p.enter && { enter: p.enter }) }, ...rest);
  if (lane === 'main' && !rest.length && short > near) if (edit.free) edit.main.splice(i + 1, 0, ...(edit.main[i + 1] ? [{ gap: true, from: 0, to: short }] : [])); else closeUp(edit, p.at + long, end(p));
}
/** Where a piece `long` seconds long lands on the main track when it is dropped at t: at the nearest cut, or right there when the magnet is off and nothing is in its way. */
export function landing(edit, t, long) {
  const { main, shown } = lanes(edit), edges = [...main.filter((p, k) => !main[k - 1]?.gap).map(p => p.at), shown], edge = edges.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
  const open = !!edit.free && Math.abs(edge - t) >= SHORT && !main.some(p => !p.gap && p.at < t + long - near && end(p) > t + near);
  return { at: open ? t : edge, open };
}
/** Turns layers off, neither seen nor heard in the preview and in the export, or on again. */
export function hide(edit, list, off) {
  for (const { lane, i } of list) if (off) edit[lane][i].off = true; else delete edit[lane][i].off;
}
/**
 * Moves a picture between the main track and the one above it, to start at t. Returns the piece; null, with nothing changed, when the
 * main track would be left empty or the picture would come after the end of the video. The project's own video leaves its voice and an empty stretch behind,
 * so what follows stays on the voice.
 */
export function climb(edit, { lane, i }, t) {
  const next = structuredClone(edit), { at: was, ...p } = next[lane][i];
  let to;
  if (lane === 'over') {
    const { at, open } = landing(next, t, len(p));
    next.over.splice(i, 1);
    if (open) { spread(next, [...stand(next), { p, at }]); to = { lane: 'main', i: next.main.indexOf(p) }; } else to = insert(next, at, p);
  } else {
    if (!p.media) { detach(next); next.free = true; }
    if (!remove(next, { lane, i })) return null;
    to = lay(next, 'over', Math.max(0, t), { ...p, vol: p.media ? p.vol ?? 1 : 0 });
    if (next.over[to.i].at > lanes(next).length - SHORT) return null;
  }
  Object.assign(edit, next);
  return to;
}
/** Gives the voice a track of its own: from now on it stays as it is, whatever happens to the picture. */
export function detach(edit) { edit.voice ??= lanes(edit).voice.map(({ at, from, to }) => ({ at, from, to })); }
