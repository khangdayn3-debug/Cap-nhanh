// Zoom in, zoom out, always around the middle of the frame. An opening move hooks the viewer; after that the picture only
// closes in while an important caption is on screen, and falls back when it leaves. Sizes and speed come from a reference reel.
import { unitsOf } from './captions.js';

const CLOSE = 1.25, HOOK = 1.39, SECS = 0.7;

/** The moves of the whole video: at `start` the picture leaves size `from` for size `to`. */
export function planCamera(cues) {
  if (!cues.length) return [];
  const marked = cues.some(c => c.words.some(w => w.em)); // styles without emphasis ask the lexicon which captions matter
  const spans = [];
  for (const { words, start, end } of cues) {
    if (!(marked ? words.some(w => w.em) : unitsOf(words).some(u => u.score >= 2))) continue;
    if (spans.length && start - spans.at(-1).end < 1) spans.at(-1).end = end; // no time to fall back in between: stay close
    else spans.push({ start, end });
  }
  const moves = spans.flatMap(s => [{ start: s.start, from: 1, to: CLOSE }, { start: s.end, from: CLOSE, to: 1 }]);
  if (spans[0]?.start < 1) Object.assign(moves[0], { start: 0, to: HOOK }), moves[1].from = HOOK; // the first words matter: hook by closing in on them
  else moves.unshift({ start: 0, from: HOOK, to: 1 });
  return moves;
}

/** How large the picture is at t. */
export function zoomAt(moves, t) {
  const m = moves.findLast(m => t >= m.start);
  return m ? m.from + (m.to - m.from) * (1 - (1 - Math.min(1, (t - m.start) / SECS) ** 1.5) ** 4) : 1; // quick start, long settling
}
