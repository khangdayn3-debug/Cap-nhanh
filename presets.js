// Presets: everything that was adjusted in one video, to be put on another: the look of the captions and the camera, the colours, the
// transitions, the music and how loud all is. Words, cuts and what was moved by hand belong to their video and stay behind.
import * as T from './timeline.js';

const round = v => Math.round(v * 1000) / 1000;
const clean = nodes => structuredClone(nodes).map(n => { if (n.color.window) delete n.color.window.path; return n; }); // the way a window took belongs to its video
/** The most frequent of a list of plain things. */
const usual = list => { const all = list.map(v => JSON.stringify(v)); return all.length ? JSON.parse(all.toSorted((a, b) => all.filter(x => x === b).length - all.filter(x => x === a).length)[0]) : undefined; };

/** `soundOf(media)`: the name of a sound in the library, if it is from there. */
export function make(edit, look, soundOf) {
  const own = edit.main.filter(p => !p.media && !p.gap), tune = edit.music.find(p => soundOf(p.media));
  return {
    look: { ...look }, nodes: usual(own.map(p => p.nodes?.length ? clean(p.nodes) : null)),
    cross: usual(T.cuts(edit).map(i => edit.main[i].enter || null)), loud: edit.loud, mute: !!edit.mute,
    music: tune && { sound: soundOf(tune.media), vol: tune.vol, rise: tune.rise, fall: tune.fall }
  };
}
/** Puts the preset on an edit: its nodes go on every clip of the video in place of their own. The music and the look are up to the caller. */
export function wear(edit, { nodes, cross, loud, mute }) {
  for (const p of edit.main) if (!p.media && !p.gap) { if (nodes) p.nodes = structuredClone(nodes); else delete p.nodes; }
  if (cross !== undefined) T.cross(edit, T.cuts(edit), cross?.kind, cross?.secs, cross?.quiet);
  edit.loud = loud; if (mute) edit.mute = true; else delete edit.mute;
}

export const all = () => { try { return JSON.parse(localStorage.getItem('presets')) || {}; } catch { return {}; } };
export const store = list => localStorage.setItem('presets', JSON.stringify(list));
