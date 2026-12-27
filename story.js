// The "Kể chuyện" style. A language model cuts the transcript into short screens and marks the emphasis; this file maps
// its answer back onto the timed words, paces the screens so they can be read, and sets them.
import { Rules, langOf, unitsOf, place, dragged } from './captions.js';

const norm = text => Rules.norm(text);
const set = text => new Set(text.split(' '));
const FILLER = set('những các cái là chỉ thôi thì mà và của để cho rất the a an of to is and'); // never at the edge of an emphasis
const OPENS = set('là thì mà để của và nhưng vì nên những các cái một rất được bị với cho khi nếu the a an of to and but for with is are'); // open a row, never close one
export const OFFLINE = 'Chưa dùng được AI, đang chia chữ tạm.';

/* ---------- planning: b = starts a screen, em = emphasized ---------- */

const group = words => words.reduce((out, w) => { if (w.b || !out.length) out.push([]); out.at(-1).push(w); return out; }, []);
const chars = ws => ws.reduce((n, w) => n + w.text.length + 1, -1);

/** Minute-sized pieces, cut at the longest pause so the model sees whole thoughts. */
function pieces(words, max = 260) {
  const out = [];
  let rest = words;
  while (rest.length > max) {
    let cut = max;
    for (let i = max - 90, gap = -1; i <= max; i++) {
      const g = rest[i].start - rest[i - 1].end;
      if (g > gap) { gap = g; cut = i; }
    }
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return rest.length ? [...out, rest] : out;
}

const onset = w => norm(w.text).normalize('NFD').match(/^[b-df-hj-np-tv-xzđ]+/)?.[0];
/** Where to break words in two: even halves, whole compounds, whole emphasis, and connecting words opening the second half. */
function halve(ws) {
  const inside = new Set(unitsOf(ws).filter(u => u.lexical).flatMap(u => ws.slice(u.first + 1, u.last + 1)));
  const cost = i => Math.abs(chars(ws.slice(0, i)) - chars(ws.slice(i))) + (inside.has(ws[i]) ? 14 : 0) + (ws[i].em && ws[i - 1].em ? 40 : 0) +
    (onset(ws[i]) && onset(ws[i]) === onset(ws[i - 1]) ? 7 : 0) + (ws.length > 3 && (i === 1 || i === ws.length - 1) ? 10 : 0) + // "nhẹ nhàng", "khó khăn"; no word alone
    (OPENS.has(norm(ws[i - 1].text)) ? 10 : 0) - (OPENS.has(norm(ws[i].text)) ? 4 : 0) - Math.min(8, (ws[i].start - ws[i - 1].end) * 20);
  let cut = 1;
  for (let i = 2; i < ws.length; i++) if (cost(i) < cost(cut)) cut = i;
  return [ws.slice(0, cut), ws.slice(cut)];
}
const chop = (ws, max) => ws.length <= max ? [ws] : halve(ws).flatMap(half => chop(half, max));

const MOST = 3; // words in an emphasis: more than that and nothing stands out
/** Trims filler off a marked run and completes a compound it cut through; null when nothing worth showing is left. */
export function tidy(ws, from, to) {
  for (const u of unitsOf(ws)) if (u.lexical && u.first <= to && u.last >= from) { from = Math.min(from, u.first); to = Math.max(to, u.last); }
  while (from < to && FILLER.has(norm(ws[from].text))) from++;
  while (from < to && FILLER.has(norm(ws[to].text))) to--;
  return to - from < MOST && !(from === to && Rules.isStop(ws[to], langOf(ws))) ? [from, to] : null;
}

/** Lines the model's answer up with the words that were spoken; false when it strayed too far from them. */
export function applyPlan(words, { text }) {
  const got = [];
  text.split('\n').filter(line => line.trim()).forEach((line, screen) => {
    let open = false;
    for (const raw of line.trim().split(/\s+/)) {
      if (raw.includes('[')) open = true;
      if (norm(raw)) got.push({ key: norm(raw), screen, em: open });
      if (raw.includes(']')) open = false;
    }
  });
  // Longest common subsequence: the model sometimes drops or corrects a word, the captions never do.
  const n = words.length, m = got.length, said = words.map(w => norm(w.text));
  const len = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    len[i][j] = said[i] === got[j].key ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  }
  if (!n || len[0][0] < n * 0.8) return false;
  const at = new Array(n);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (said[i] === got[j].key) at[i++] = got[j++];
    else if (len[i + 1][j] >= len[i][j + 1]) i++; else j++;
  }
  for (let i = 0; i < n; i++) at[i] ||= at[i - 1] || at.find(Boolean); // an unmatched word joins its neighbour

  words.forEach((w, i) => { w.b = !i || at[i].screen !== at[i - 1].screen; w.em = at[i].em; });
  finish(words);
  return true;
}

/** Marks the one phrase the lexicon is sure about; with several, none stands out. */
function color(ws) {
  const keys = unitsOf(ws).filter(u => u.score >= 2 && u.last - u.first < MOST);
  if (keys.length === 1) ws.slice(keys[0].first, keys[0].last + 1).forEach(w => { w.em = true; });
}

/** Offline stand-in: even screens, and emphasis only on phrases the lexicon is sure about. */
export function planLocally(words) {
  words.forEach((w, i) => { w.b = !i || w.start - words[i - 1].end > 0.6 || /[.!?…]$/.test(words[i - 1].text); w.em = false; });
  for (const phrase of group(words)) for (const ws of chop(phrase, 8)) { ws[0].b = true; color(ws); }
  finish(words);
}

/** Both planners end here: screens that can be read in time, each with one short emphasis and something plain beside it, or none. */
function finish(words) {
  for (const ws of group(words)) for (const part of chop(ws, 9)) part[0].b = true;
  for (let again = true; again;) { // a screen that flashes by joins its neighbour
    again = false;
    const s = group(words);
    const fits = (a, b) => a && b && b[0].start - a.at(-1).end < 0.6 && a.length + b.length <= 9 && !(a.length > 4 && /^\p{Lu}/u.test(b[0].text));
    const join = (a, b) => { b[0].b = false; again = true; if (b.some(w => w.em)) a.forEach(w => { w.em = false; }); };
    for (let i = 0; i < s.length && !again; i++) {
      if (s[i].length > 2 && (s[i + 1]?.[0].start ?? Infinity) - s[i][0].start >= 1.3) continue;
      if (fits(s[i], s[i + 1])) join(s[i], s[i + 1]);
      else if (fits(s[i - 1], s[i])) join(s[i - 1], s[i]);
    }
  }
  for (const ws of group(words)) {
    const a = ws.findIndex(w => w.em), b = ws.findLastIndex(w => w.em);
    let span = a < 0 || !ws.slice(a, b + 1).every(w => w.em) ? null : tidy(ws, a, b);
    if (span && ws.length > 2 && span[1] - span[0] === ws.length - 1) span = [halve(ws)[0].length, ws.length - 1]; // all of it marked: the second half keeps it
    ws.forEach((w, i) => { w.em = !!span && i >= span[0] && i <= span[1]; });
    if (span && span[0] && Math.min(chars(ws.slice(0, span[0])), chars(ws.slice(span[1] + 1))) > 14) ws[span[1] + 1].b = true; // too long on both sides for two rows
  }
}

/** Plans every word with the first of `ways` that answers; each takes (text, signal). Resolves to false when any part had to be planned offline. */
export async function planStory(words, signal, ways) {
  const results = await Promise.all(pieces(words).map(async part => {
    for (const way of ways) try {
      if (applyPlan(part, await way(part.map(w => w.text).join(' '), signal))) return true;
    } catch (e) { if (signal.aborted) throw e; }
    planLocally(part);
    return false;
  }));
  return results.every(Boolean);
}

/**
 * Turns the picked words of a screen into its emphasis, or back into plain words when they all are emphasized.
 * A screen has one unbroken emphasis: neighbouring emphasized words stay in it, any other gives way.
 */
export function stress(ws, picked) {
  const at = ws.flatMap((w, i) => picked.has(w) ? [i] : []);
  let a = at[0], b = at.at(-1);
  if (at.every(i => ws[i].em)) {
    for (const i of at) ws[i].em = false;
    a = ws.findIndex(w => w.em);
    if (a < 0) return;
    b = a;
  }
  while (ws[a - 1]?.em) a--;
  while (ws[b + 1]?.em) b++;
  ws.forEach((w, i) => { w.em = i >= a && i <= b; });
}

/* ---------- pacing ---------- */
const LEAD = 0.08; // a word starts to show this long before it is spoken
// Seconds. Without overshoot, drift or overlap, and nearly there after 0.2: slower or livelier made the user dizzy, shorter looked jerky.
const FADE = 0.1, RISE = 0.24, SHOW = 0.18, OUT = 0.1; // SHOW: the fade of an emphasis
/** Every word shows as it is spoken, and a screen makes room for the next one on time. Before a pause it lingers until it can be read. */
export function storyCues(words) {
  let turns = 0;
  const cues = group(words).map(ws => {
    const a = ws.findIndex(w => w.em), b = ws.findLastIndex(w => w.em);
    return { words: ws, move: a < 0 ? undefined : turns++ % MOVES.length, parts: a < 0 ? [ws, [], []] : [ws.slice(0, a), ws.slice(a, b + 1), ws.slice(b + 1)] };
  });
  cues.forEach((c, i) => {
    const next = cues[i + 1]?.words[0].start - LEAD || Infinity, last = c.parts.filter(p => p.length).at(-1)[0].start;
    c.start = Math.max(c.words[0].start - LEAD, 0);
    const read = Math.max(c.start + Math.max(1.6, chars(c.words) / 15), last + 1.2) + OUT;
    c.end = Math.min(Math.max(c.words.at(-1).end + 1.3, read), next);
    c.at = c.words.map(w => Math.max(c.start, Math.min(w.start - LEAD, c.end - OUT - 0.45))); // the last words come a little early when the next screen follows at once, or nobody could read them
  });
  return cues;
}

/* ---------- setting ---------- */
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
/**
 * The faces words can be set in. size evens out how large they look; track: how much tighter than the font's own spacing, none
 * for joined letters; tall: height of small letters and capitals; bold: extra weight.
 */
export const FACES = {
  grot: { name: 'Đậm khít (Arimo)', font: '700', family: 'Arimo', track: 0.05, size: 1, tall: [0.53, 0.7], bold: 0.02 },
  pinyon: { name: 'Thư pháp mảnh (Pinyon)', font: '400', family: 'Pinyon Script', track: 0, size: 1.3, tall: [0.34, 0.7], bold: 0.02, breve: true },
  sans: { name: 'Đậm tròn (Hanken)', font: '900', family: 'Hanken Grotesk', track: 0.043, size: 1, tall: [0.53, 0.7] },
  serif: { name: 'Serif nghiêng', font: 'italic 700', family: 'Playfair Display', track: 0.02, size: 1, tall: [0.52, 0.7] },
  script: { name: 'Viết tay', font: '400', family: 'Great Vibes', track: 0, size: 1.25, tall: [0.36, 0.62], bold: 0.018 } // its hairlines vanish on video without a little extra weight
};
/** Canvas text does not load web fonts by itself. */
export const loadFaces = () => Promise.all(Object.values(FACES).map(f => document.fonts.load(`${f.font} 20px "${f.family}"`, 'aệ')));

/** The face a word was given by hand; undefined when it follows the style. */
export const faceOf = word => FACES[word.font];

/** One row of words with the place and the height of every letter, so rows can be fitted into each other. */
function setRow(ctx, words, texts, size, face) {
  const row = { px: size, face, words: [], glyphs: [], w: 0 };
  let left = 0;
  words.forEach((word, i) => {
    const own = faceOf(word) || face, px = size * own.size / face.size, text = texts[i];
    const w = { word, text, face: own, px, font: `${own.font} ${px}px "${own.family}"`, glyphs: [] };
    ctx.font = w.font;
    const reach = part => ctx.measureText(part).width - part.length * own.track * px;
    let before = '';
    for (const ch of text) {
      const m = ctx.measureText(ch), g = { ch, x: left + reach(before), w: m.width, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent };
      w.glyphs.push(g); row.glyphs.push(g);
      before += ch;
    }
    row.words.push(w);
    left += reach(text + ' ');
  });
  row.w = row.glyphs.at(-1).x + row.glyphs.at(-1).w;
  row.up = Math.max(...row.glyphs.map(g => g.up)); row.down = Math.max(...row.glyphs.map(g => g.down));
  return row;
}

/** Draws one word with its row's baseline starting at x, y. */
function letters(g, w, x, y) {
  g.font = w.font; g.lineJoin = 'round'; g.lineWidth = w.px * (w.face.bold || 0);
  const put = (text, x) => { g.fillText(text, x, y); if (w.face.bold) g.strokeText(text, x, y); };
  if (w.face.track) w.glyphs.forEach(q => put(q.ch, x + q.x)); else put(w.text, x + w.glyphs[0].x);
  if (w.face.breve) for (const q of w.glyphs) if (q.ch.normalize('NFD').includes('\u0306')) { // the left half of this font's breve is a hairline: on video ă read as á
    const at = (dx, dy) => [x + q.x + dx * w.px, y - dy * w.px];
    g.lineCap = 'round'; g.lineWidth = w.px * 0.045;
    g.beginPath(); g.moveTo(...at(0.285, 0.5)); g.bezierCurveTo(...at(0.275, 0.4), ...at(0.36, 0.385), ...at(0.47, 0.485)); g.stroke();
  }
}

/** The shape of a line on a coarse grid, to measure how much of it another line would cover. */
function shape(line, cell) {
  const left = 6, up = Math.ceil(line.up / cell) + 2, c = document.createElement('canvas');
  c.width = Math.ceil(line.w / cell) + left * 2; c.height = up + Math.ceil(line.down / cell) + 2;
  const g = c.getContext('2d', { willReadFrequently: true }), { width, height } = c;
  g.scale(1 / cell, 1 / cell);
  for (const r of line.rows) for (const w of r.words) letters(g, w, left * cell + r.dx, up * cell);
  const data = g.getImageData(0, 0, width, height).data, bits = new Uint8Array(width * height), dots = [];
  for (let i = 0; i < bits.length; i++) if (data[i * 4 + 3] > 110) { bits[i] = 1; dots.push([i % width - left, Math.floor(i / width) - up]); }
  c.width = 0;
  return { dots, covers: (x, y) => x >= -left && x < width - left && y >= -up && y < height - up && bits[(y + up) * width + x + left] === 1 };
}

/**
 * Tucks `low` under `top` as close as it goes: letters interlock but never cover each other, or accents
 * would disappear. Trying a few places left and right lets the letters fall into gaps.
 */
function* tuck(top, low, unit, room, gap) {
  const cell = 4 * unit, a = shape(top, cell);
  yield;
  const b = shape(low, cell), key = low.rows.some(r => r.key), plain = !key && !top.rows.some(r => r.key);
  const sway = plain ? 0 : clamp((room - low.w) / 2, 0, 70 * unit);
  const mid = top.x + top.w / 2, least = Math.max(...low.rows.map(r => r.px * r.face.tall[+/^\p{Lu}/u.test(r.words[0].text)])) * 0.8;
  const near = plain ? 2 : 4, clear = plain || key ? 0 : 8; // the dot under an emphasis must not land on the row below
  let best = null, first = 0;
  for (let y = least; y < 3 * low.up + top.down && !(best && y > first + 60 * unit); y += cell) for (let dx = -sway; dx <= sway; dx += 12 * unit) {
    yield;
    const x = mid + dx - low.w / 2, sx = Math.round((top.x - x) / cell), sy = Math.round(y / cell);
    if (a.dots.some(([i, j]) => b.covers(i + sx, j - sy) || b.covers(i + sx, j - sy + clear) || b.covers(i + sx - near, j - sy) || b.covers(i + sx + near, j - sy))) continue; // an accent right beside a letter reads as part of it
    const cost = y + Math.abs(mid + dx) * 0.12;
    first ||= y;
    if (!best || cost < best.cost) best = { cost, x, y };
  }
  low.x = best ? best.x : mid - low.w / 2; low.y = top.y + (best ? best.y + (plain ? cell * 2 : 0) + gap : top.down + low.up);
}

/** Splits words into about `most` short rows of even length, for a stacked caption; a compound stays together where it fits. */
export function pile(ws, most) {
  const inside = new Set(unitsOf(ws).filter(u => u.lexical).flatMap(u => ws.slice(u.first + 1, u.last + 1)));
  const goal = Math.max(7, chars(ws) / most), best = [{ cost: 0 }], rows = [];
  for (let to = 1; to <= ws.length; to++) for (let from = Math.max(0, to - 4); from < to; from++) {
    const cost = best[from].cost + (chars(ws.slice(from, to)) - goal) ** 2 + (inside.has(ws[from]) ? 30 : 0) + (to < ws.length && to - from > 1 && OPENS.has(norm(ws[to - 1].text)) ? 8 : 0);
    if (!best[to] || cost < best[to].cost) best[to] = { cost, from };
  }
  for (let to = ws.length; to; to = best[to].from) rows.unshift(ws.slice(best[to].from, to));
  return rows;
}
/** The rows of a caption broken by hand, each as runs of plain and emphasized words; null when the app breaks it. */
export function byHand(ws) {
  if (!ws[0].single && !ws.some((w, i) => i && w.nl)) return null;
  const rows = [];
  ws.forEach((w, i) => {
    if (!i || w.nl && !w.single) rows.push([]);
    if (!rows.at(-1).length || !!w.em !== !!ws[i - 1].em) rows.at(-1).push([]);
    rows.at(-1).at(-1).push(w);
  });
  return rows;
}
/**
 * One or two lines that read as one block: plain words in one face, the one emphasis large in another and lying on top.
 * With words on both sides of it, the shorter side shares its line, or both when they are one word each around two. Without an emphasis all words are of one size.
 * With breaks set by hand (`nl`: a word that opens a row), or set to one row (`single`), the rows are just those. Stacked (`upright`), it is a column of short rows of one size, the emphasis on a row of its own.
 */
function* compose(ctx, W, H, cue, s) {
  const unit = Math.min(W, H) / 1080 * s.size / 84, room = W * 0.9, face = FACES[s.face] || FACES.pinyon, lead = FACES[s.leadFace] || FACES.grot;
  const capital = w => !!w && /^\p{Lu}/u.test(w.text);
  const show = (w, key, first) => {
    const i = cue.words.indexOf(w), name = capital(w) && (capital(cue.words[i - 1]) || capital(cue.words[i + 1])); // a lone capital only marks where a sentence started
    const text = (name ? w.text : w.text.toLocaleLowerCase('vi')).normalize('NFC').replace(/(?<=.)[.,;:…]+$/u, ''); // the break already says it
    return key ? first ? text.replace(/\p{L}/u, c => c.toLocaleUpperCase('vi')) : text : s.upper ? text.toLocaleUpperCase('vi') : text; // an emphasis starts with a capital; script capitals cannot be read in a row
  };
  const [before, point, after] = cue.parts, { upright } = cue.words[0], hand = !upright && byHand(cue.words);
  const row = (ws, px) => { const key = point.includes(ws[0]); return Object.assign(setRow(ctx, ws, ws.map(w => show(w, key, w === point[0])), px, key ? face : lead), { key }); };
  const wide = ws => ws.length ? row(ws, 100).w / 100 : 0; // per pixel of size
  const fit = width => Math.min(width * unit, room);
  let lines, plain, large = 0, size = p => point.includes(p[0]) ? large : plain;
  if (upright) {
    const most = point.length ? 4 : 5, share = ws => Math.max(1, Math.round(most * ws.length / (before.length + after.length)));
    const above = pile(before, share(before)), below = pile(after, share(after));
    lines = [...above, ...(point.length ? [point] : []), ...below].map(p => [p]);
    plain = Math.min(132 * lead.size * unit, fit(660) / Math.max(0, ...[...above, ...below].map(wide)));
    large = Math.min(230 * face.size * unit, fit(880) / wide(point), plain * 2 * face.size / lead.size);
  } else if (hand) {
    const step = 1.75 * face.size / lead.size; // how much larger than the plain words the emphasis is
    lines = hand;
    plain = Math.min((point.length ? 92 : 104) * lead.size * unit, fit(900) / Math.max(...hand.map(parts => parts.reduce((n, p, i) => n + (i ? 0.3 : 0) + wide(p) * (point.includes(p[0]) ? step : 1), 0))));
    large = Math.min(176 * face.size * unit, plain * step);
  } else if (point.length) {
    const both = before.length && after.length, right = chars(after) <= chars(before), single = before.length === 1 && point.length === 2 && after.length === 1; // word, two emphasized, word: one line
    const beside = !both ? [] : single ? [before, after] : [right ? after : before], aside = beside.reduce((n, p) => n + wide(p) + 0.3, 0);
    lines = !both ? [before, point, after].filter(p => p.length).map(p => [p]) : single ? [[before, point, after]] : right ? [[before], [point, after]] : [[before, point], [after]];
    const alone = both ? right ? before : after : before.length ? before : after, most = 176 * face.size, step = 1.75 * face.size / lead.size;
    plain = Math.min((both ? 92 : 104) * lead.size * unit, fit(870) / wide(alone), both ? fit(900) / (aside + step * wide(point)) : Infinity);
    large = Math.min(most * unit, both ? (fit(900) - aside * plain) / wide(point) : fit(860) / wide(point));
  } else {
    lines = (chars(before) > 14 && before.length > 1 ? halve(before) : [before]).map(p => [p]);
    plain = Math.min(104 * lead.size * unit, fit(870) / Math.max(...lines.map(([p]) => wide(p)))); // both rows in the size of the words around an emphasis
  }
  const set = lines.map(parts => {
    const rows = parts.map(p => row(p, size(p)));
    rows.forEach((r, i) => { r.dx = i ? rows[i - 1].dx + rows[i - 1].w + 0.3 * plain : 0; });
    return { rows, w: rows.at(-1).dx + rows.at(-1).w, up: Math.max(...rows.map(r => r.up)), down: Math.max(...rows.map(r => r.down)) };
  });
  set[0].x = -set[0].w / 2; set[0].y = 0;
  for (let i = 1; i < set.length; i++) yield* tuck(set[i - 1], set[i], unit, W * 0.92, (upright ? 6 : s.flat ? 14 : 0) * unit); // flat letters have no shadow to tell the rows apart
  if (upright || set.length > 2) {
    const gaps = set.map((l, i) => i && l.y - set[i - 1].y), even = i => i && ![...set[i].rows, ...set[i - 1].rows].some(r => r.key), step = Math.max(...gaps.filter((_, i) => even(i))) + 4 * unit;
    set.reduce((y, l, i) => { if (!l.rows.some(r => r.key)) l.x = -l.w / 2; return l.y = y + (even(i) ? step : gaps[i]); }, 0); // plain rows stand equally far apart, in the middle
  }
  const mid = (Math.min(...set.map(l => l.x)) + Math.max(...set.map(l => l.x + l.w))) / 2;
  return set.flatMap(l => l.rows.map(r => Object.assign(r, { x: l.x + r.dx + W / 2 - mid, y: l.y })));
}

/**
 * Every word is painted once with its shadow, blurred copy and glow, then only moved and faded: blurs are too slow to
 * redraw per frame. Unless `flat` leaves them in one plain color, the letters are solid: a face lit from above, bevelled edges, a side below it and the shadow it casts.
 */
function paint(row, w, color, glow, flat) {
  const x0 = w.glyphs[0].x, end = w.glyphs.at(-1);
  const make = (pad, k, draw) => { // k: a wide blur looks the same painted small and enlarged
    const c = document.createElement('canvas'), wide = Math.ceil(end.x + end.w - x0 + pad * 2), high = Math.ceil(row.up + row.down + pad * 2);
    c.width = Math.ceil(wide * k); c.height = Math.ceil(high * k);
    const g = c.getContext('2d');
    g.scale(k, k); g.fillStyle = g.strokeStyle = color;
    const all = (dx = 0, dy = 0) => letters(g, w, pad - x0 + dx, pad + row.up + dy);
    draw(all, (tint, blur, alpha = 1, drop = 0) => { // the shadow alone, the letters themselves stay outside the canvas
      g.globalAlpha = alpha; g.shadowColor = tint; g.shadowBlur = blur * row.px * k; g.shadowOffsetX = 1e4 * k; g.shadowOffsetY = drop * row.px * k;
      all(-1e4); g.shadowColor = 'transparent'; g.globalAlpha = 1;
    }, g, wide, high);
    return { c, dx: x0 - pad, dy: -row.up - pad, w: c.width / k, h: c.height / k };
  };
  const near = Math.ceil(row.px * 0.5), deep = row.px * 0.042, edge = Math.max(0.6, row.px * 0.016);
  const rim = (tint, by) => make(near, 1, (all, _, g) => { g.fillStyle = g.strokeStyle = tint; all(); g.globalCompositeOperation = 'destination-out'; all(0, by); });
  const front = !flat && make(near, 1, (all, _, g, wide, high) => {
    all();
    g.globalCompositeOperation = 'source-atop';
    const light = g.createLinearGradient(0, near + row.up - row.px * 0.72, 0, near + row.up + row.px * 0.05);
    for (const [at, tint] of [[0, 'rgba(255,255,255,.3)'], [0.45, 'rgba(255,255,255,0)'], [1, 'rgba(20,30,50,.12)']]) light.addColorStop(at, tint);
    g.fillStyle = light; g.fillRect(0, 0, wide, high);
    for (const [tint, by, alpha] of [['#fff', edge, 0.75], ['#0a1020', -edge, 0.3]]) { const r = rim(tint, by); g.globalAlpha = alpha; g.drawImage(r.c, 0, 0); r.c.width = 0; }
  });
  const sharp = flat ? make(near, 1, all => all()) : make(near, 1, (all, shade, g, wide, high) => {
    for (let d = deep; d > 0; d -= Math.max(0.5, deep / 8)) all(0, d);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(8,12,24,.7)'; g.fillRect(0, 0, wide, high);
    g.globalCompositeOperation = 'destination-over';
    shade('#000', 0.05, 0.6 - 0.3 * glow, 0.05); shade('#000', 0.22, Math.max(0, 0.8 - 1.4 * glow), 0.1); // glowing letters keep only enough shadow to tell the layers apart
    g.globalCompositeOperation = 'source-over'; g.drawImage(front.c, 0, 0);
  });
  if (front) front.c.width = 0;
  return {
    x: x0, w: end.x + end.w - x0, word: w.word, sharp,
    glow: glow > 0 && make(Math.ceil(row.px * 1.6), 0.25, (all, shade) => { for (const [blur, alpha] of GLOW) shade(color, blur, Math.min(1, alpha * glow)); })
  };
}
const GLOW = [[1.6, 1], [0.8, 0.9], [0.3, 0.8]]; // blur in letter heights, strength: a wide haze, then brighter towards the letters

let kept = []; // painted screens, the one used last at the end: that on show, the next one and those just left
let loads = 0; // a face that arrives late has its screens painted again
globalThis.document?.fonts?.addEventListener?.('loadingdone', () => { loads++; });
const free = ({ items }) => items.forEach(i => { for (const p of [i.sharp, i.glow]) if (p) p.c.width = 0; }); // iOS frees canvas memory late, and stops drawing when it runs out
/** Paints a screen in small steps, as doing it at once takes longer than a frame. */
function* paintAll(screen, ctx, W, H, cue, s) {
  let k = cue.held || cue.words[0].zoom || 1, rows;
  for (let again = k > 1; ; again = false) { // enlarged by laying it out for a larger frame, so the letters stay crisp; at most as wide as the frame is
    rows = yield* compose(ctx, W * k, H * k, cue, s);
    const most = again ? k * 0.96 * W / (Math.max(...rows.map(r => r.x + r.w)) - Math.min(...rows.map(r => r.x))) : k;
    if (most >= k) break;
    k = Math.max(1, most);
  }
  const top = Math.min(...rows.map(r => r.y - r.up)), height = Math.max(...rows.map(r => r.y + r.down)) - top, { items } = screen;
  const tint = w => w.color || w.em && s.key || s.lead;
  Object.assign(screen, { k, top, height, px: Math.max(...rows.filter(r => r.y === rows.at(-1).y).map(r => r.px)), way: 0.3 * Math.min(...rows.map(r => r.px)) }); // way: how far words travel
  for (const r of rows) for (const w of r.words) {
    yield;
    const n = cue.words.indexOf(w.word);
    items.push({ ...paint(r, w, tint(w.word), s.glow / 100, s.flat), r, n, at: cue.at[n] });
  }
  items.sort((a, b) => a.r.key - b.r.key); // the emphasis lies on top
}
function screenOf(ctx, W, H, cue, s) {
  const id = [W, H, cue.held || cue.words[0].zoom, cue.words[0].single, cue.words[0].upright, s.size, s.upper, FACES[s.face]?.family, FACES[s.leadFace]?.family, s.lead, s.key, s.flat, s.glow, loads, ...cue.parts.map(p => p.length), ...cue.words.flatMap(w => [w.text, !!w.em, w.nl, w.color, faceOf(w)?.family])].join();
  let screen = kept.find(k => k.id === id && (k.done || k.cue === cue));
  if (screen) {
    kept.splice(kept.indexOf(screen), 1);
    if (screen.cue !== cue) { screen.cue = cue; for (const i of screen.items) { i.word = cue.words[i.n]; i.at = cue.at[i.n]; } } // after an edit the captions are new, but look the same
  }
  else {
    while (kept.length > 3) free(kept.shift());
    screen = { cue, id, items: [] };
    screen.steps = paintAll(screen, ctx, W, H, cue, s);
  }
  kept.push(screen);
  return screen;
}
/** Paints on for some `ms`. */
function work(ctx, screen, ms) {
  const until = performance.now() + ms;
  ctx.save();
  while (!screen.done && performance.now() < until) screen.done = screen.steps.next().done;
  ctx.restore();
}
/** Paints a screen that comes up soon, some 6 ms at a time, so that no frame is missed when it appears. `cue` is the one on show: while its words still move it is left alone, unless the next comes within 1.5 seconds. */
export function prepare(t, cue, ctx, ...about) {
  if (cue && t < Math.max(...cue.at) + 0.4 && about[2].start - t > 1.5) return;
  work(ctx, screenOf(ctx, ...about), 6);
}

/** A whole screen for the iPhone app: its painted words, where they stand and when they come in. Look.swift moves them as drawStory() does. */
export function bakeStory(ctx, W, H, cue, s) {
  const screen = screenOf(ctx, W, H, cue, s);
  if (!screen.done) work(ctx, screen, Infinity);
  const { items, top, height, px, way, k } = screen, X = x => x + W * (1 - k) / 2;
  const { top: y, behind } = place(H, s, cue, height, px), by = dragged(W, H, cue, X(Math.min(...items.map(i => i.r.x + i.x))), X(Math.max(...items.map(i => i.r.x + i.x + i.w))), y, y + height);
  const picture = (i, p) => p ? { url: p.c.toDataURL(), x: Math.round(i.r.x + p.dx), y: i.r.y + p.dy, w: p.w, h: p.h } : undefined;
  return { start: cue.start, end: cue.end, behind, x: X(0) + by.x, y: y - top + by.y, items: items.map(i => ({
    at: i.at, way, px: i.r.px, cx: i.r.x + i.x + i.w / 2, cy: i.r.y - i.r.up / 2, move: i.word.em ? cue.move : undefined, sharp: picture(i, i.sharp), glow: picture(i, i.glow) })) };
}

const settle = p => 1 - (1 - p) ** 4, swing = p => p * p * (3 - 2 * p); // most of the way at once, then easing to a stop; slow at both ends
/** How emphasized words come in, one way per screen in turn. p runs evenly from 0 to 1 in `secs`; what is left out stays at rest. */
const MOVES = [
  { secs: 0.4, at: p => ({ size: 0.86 + 0.14 * settle(p) }) }, // grows into place
  { secs: 0.4, at: p => ({ written: swing(p) }) }, // wiped in from left to right
  { secs: 0.4, at: p => ({ size: 1.12 - 0.12 * settle(p) }) } // set down from the front
];
const SOFT = 14; // strips over which the edge of the wipe fades out

/** Nothing of the caption moves at t. */
export const still = (t, cue) => t >= Math.max(...cue.at) + Math.max(SHOW, FADE, RISE, ...MOVES.map(m => m.secs)) && t < cue.end - OUT;
/** Draws the screen and returns where each word stands, for tapping. With `later` it does not hold up a finger: it paints a little, and calls that when there is more to do. */
export function drawStory(ctx, W, H, t, cue, s, later) {
  const screen = screenOf(ctx, W, H, cue, s);
  if (!screen.done) work(ctx, screen, later ? 6 : Infinity);
  if (!screen.done) { later(); return []; }
  const { items, top, height, px, way, k } = screen, left = Math.min(...items.map(i => i.r.x + i.x)), right = Math.max(...items.map(i => i.r.x + i.x + i.w));
  const q = cue.held ? Math.min((cue.words[0].zoom || 1) / k, Math.max(1 / k, 0.96 * W / (right - left))) : 1; // while two fingers move, the painted letters are only stretched
  const X = x => W / 2 + (x - W * k / 2) * q;
  cue.size = k * q;
  const { top: y, behind } = place(H, s, cue, height * q, px * q), part = (from, secs) => clamp((t - from) / secs, 0, 1);
  cue.behind = behind;
  const by = cue.by = dragged(W, H, cue, X(left), X(right), y, y + height * q);
  ctx.save();
  ctx.translate(W / 2 + by.x, y + by.y); ctx.scale(q, q); ctx.translate(-W * k / 2, -top);
  for (const layer of ['glow', 'text']) for (const i of items) {
    const how = i.word.em && MOVES[cue.move], alpha = (how ? swing(part(i.at, SHOW)) : part(i.at, FADE)) * (1 - part(cue.end - OUT, OUT));
    if (!alpha) continue;
    const { size = 1, written = 1, rise = 0 } = how ? how.at(part(i.at, how.secs)) : { rise: 1 - settle(part(i.at, RISE)) };
    const img = layer === 'glow' ? i.glow : i.sharp;
    if (!img) continue;
    const x = Math.round(i.r.x + img.dx), top = i.r.y + img.dy + way * rise;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (size * q !== 1) ctx.imageSmoothingQuality = 'high';
    const cx = i.r.x + i.x + i.w / 2, cy = i.r.y - i.r.up / 2;
    ctx.translate(cx, cy); ctx.scale(size, size); ctx.translate(-cx, -cy);
    if (written === 1 || layer === 'glow') ctx.drawImage(img.c, x, top, img.w, img.h);
    else { // whole up to the pen, then fading out over a few strips
      const strip = Math.ceil(i.r.px * 0.05), pen = Math.round(written * (img.w + SOFT * strip));
      for (let k = 0; k <= SOFT; k++) {
        const from = k ? Math.max(0, pen - (SOFT + 1 - k) * strip) : 0, to = Math.min(img.w, pen - (SOFT - k) * strip);
        if (to <= from) continue;
        ctx.globalAlpha = alpha * (1 - k / (SOFT + 1));
        ctx.drawImage(img.c, from, 0, to - from, img.h, x + from, top, to - from, img.h);
      }
    }
    ctx.restore();
  }
  ctx.restore();
  return items.map(i => ({ word: i.word, x: X(i.r.x + i.x) + by.x, y: y + (i.r.y - i.r.up - top) * q + by.y, w: i.w * q, h: (i.r.up + i.r.down) * q }));
}
