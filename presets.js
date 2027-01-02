// Presets: everything that was adjusted in one video, to be put on another: the look of the captions and the camera, the colours, the
// transitions, the music and how loud all is. Words, cuts and what was moved by hand belong to their video and stay behind.
import * as T from './timeline.js';

const round = v => Math.round(v * 1000) / 1000;
const clean = color => { const c = structuredClone(color); if (c.window) delete c.window.path; return c; };
/** The most frequent of a list of plain things. */
const usual = list => { const all = list.map(v => JSON.stringify(v)); return all.length ? JSON.parse(all.toSorted((a, b) => all.filter(x => x === b).length - all.filter(x => x === a).length)[0]) : undefined; };

/** `soundOf(media)`: the name of a sound in the library, if it is from there. */
export function make(edit, look, soundOf) {
  const { length } = T.lanes(edit), own = edit.main.filter(p => !p.media && !p.gap), tune = edit.music.find(p => soundOf(p.media));
  return {
    look: { ...look }, clip: usual(own.map(p => p.color ? clean(p.color) : null)),
    layers: (edit.adjust || []).map(l => ({ from: round(l.at / length), to: round(Math.min(1, (l.at + l.to) / length)), row: l.row, color: clean(l.color || {}) })),
    cross: usual(T.cuts(edit).map(i => edit.main[i].enter || null)), loud: edit.loud, mute: !!edit.mute,
    music: tune && { sound: soundOf(tune.media), vol: tune.vol, rise: tune.rise, fall: tune.fall }
  };
}
/** Puts the preset on an edit in place of its own colours; layers take the same part of the video as before. The music and the look are up to the caller. */
export function wear(edit, { clip, layers, cross, loud, mute }) {
  const { length } = T.lanes(edit);
  for (const p of edit.main) if (!p.media && !p.gap) { if (clip) p.color = structuredClone(clip); else delete p.color; }
  edit.adjust = layers.filter(l => l.to > l.from).map(l => ({ at: l.from * length, from: 0, to: Math.max(0.2, (l.to - l.from) * length), still: true, row: l.row, color: structuredClone(l.color) }));
  T.stack(edit);
  if (cross !== undefined) T.cross(edit, T.cuts(edit), cross?.kind, cross?.secs, cross?.quiet);
  edit.loud = loud; if (mute) edit.mute = true; else delete edit.mute;
}

export const all = () => { try { return JSON.parse(localStorage.getItem('presets')) || {}; } catch { return {}; } };
export const store = list => localStorage.setItem('presets', JSON.stringify(list));
