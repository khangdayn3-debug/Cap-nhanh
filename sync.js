// Puts edited words back on the voice: words that were heard take the time they were heard at, the others share the voice
// between them. Works on the phone, from the first recognition and the moments that are not silent.
const RATE = 100; // values per second

/** 1 where somebody speaks, 0 in the pauses, 100 values per second. Small enough to keep with the project. */
export function voiceOf(samples, rate) {
  const hop = rate / RATE, level = new Float32Array(Math.ceil(samples.length / hop));
  for (let i = 0; i < level.length; i++) {
    const a = Math.round(i * hop), b = Math.min(samples.length, Math.round((i + 2) * hop));
    let e = 0;
    for (let k = a; k < b; k++) e += samples[k] * samples[k];
    level[i] = Math.log10(e / Math.max(1, b - a) + 1e-9);
  }
  const by = level.toSorted(), quiet = by[Math.floor(by.length * 0.1)], clear = by[Math.floor(by.length * 0.9)];
  return Uint8Array.from(level, x => x >= quiet + 0.4 * (clear - quiet));
}

const plain = s => s.toLocaleLowerCase('vi').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
const bare = s => s.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
/** 0-1: how likely two spellings are the same spoken word. */
function alike(a, b) {
  if (a === b) return 1;
  a = bare(a); b = bare(b);
  if (a === b) return 0.9;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return 0.8 * (1 - row[b.length] / Math.max(a.length, b.length, 1));
}
/** For every word of `a` the index of the same word in `b`, or -1; the order is kept. */
export function match(a, b) {
  const A = a.map(w => plain(w.text)), B = b.map(w => plain(w.text)), n = A.length, m = B.length, GAP = 0.6;
  const same = A.map(x => B.map(y => alike(x, y)));
  const cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i === n ? (m - j) * GAP : j === m ? (n - i) * GAP : 0));
  const pair = (i, j) => (same[i][j] < 0.5 ? 1.1 : 1 - same[i][j]) + cost[i + 1][j + 1];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) cost[i][j] = Math.min(pair(i, j), GAP + cost[i + 1][j], GAP + cost[i][j + 1]);
  const at = new Array(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (cost[i][j] === pair(i, j)) { if (same[i][j] >= 0.5) at[i] = j; i++; j++; }
    else if (cost[i][j] === GAP + cost[i + 1][j]) i++; else j++;
  }
  return at;
}

/** Syllables: groups of vowels, or every digit and letter of something like 100m2. */
const beats = text => /\d/.test(text) ? Math.max(1, plain(text).length) : Math.max(1, (bare(plain(text)).match(/[aeiouy]+/g) || []).length);

/** Shares [from, to] between words by their syllables; silence belongs to nobody. */
function lay(ws, from, to, voice) {
  const a = Math.round(from * RATE), all = Array.from({ length: Math.max(ws.length, Math.round(to * RATE) - a) }, (_, i) => a + i);
  const voiced = all.filter(t => voice?.[t]), on = voiced.length >= ws.length * 5 ? voiced : all, total = ws.reduce((n, w) => n + beats(w.text), 0);
  let done = 0;
  for (const w of ws) {
    w.start = on[Math.floor(on.length * done / total)] / RATE;
    done += beats(w.text);
    w.end = (on[Math.ceil(on.length * done / total) - 1] + 1) / RATE;
  }
}

/**
 * Sets start and end of `words`, which lie between the moments `from` and `to`, by what was `heard` there:
 * the first recognition, never edited. Without `voice` the time is shared by syllables alone.
 */
export function sync(words, heard, voice, from, to) {
  const H = heard.filter(h => (h.start + h.end) / 2 > from && (h.start + h.end) / 2 < to), at = match(words, H);
  const take = (i, j) => { words[i].start = Math.max(from, H[j].start); words[i].end = Math.min(to, H[j].end); };
  at.forEach((j, i) => { if (j >= 0) take(i, j); });
  for (let i = 0; i < words.length; i++) {
    if (at[i] >= 0) continue;
    const first = i;
    while (i + 1 < words.length && at[i + 1] < 0) i++;
    const run = words.slice(first, i + 1), before = first ? at[first - 1] : -1, after = i + 1 < words.length ? at[i + 1] : H.length;
    const lost = H.slice(before + 1, after); // heard here, but spelled otherwise or not there any more
    if (lost.length === run.length) { run.forEach((_, k) => take(first + k, before + 1 + k)); continue; }
    let a = lost.length ? Math.max(from, lost[0].start) : first ? H[before].end : from, b = lost.length ? Math.min(to, lost.at(-1).end) : after < H.length ? H[after].start : to;
    let room = 0;
    for (let t = Math.round(a * RATE); t < b * RATE; t++) room += (voice?.[t] ?? 1) / RATE;
    if (room < 0.12 * run.reduce((n, w) => n + beats(w.text), 0)) { // no room: the recognizer missed the word and gave its time to a neighbor
      if (first && a - words[first - 1].end < 0.3) { run.unshift(words[first - 1]); a = words[first - 1].start; }
      if (after < H.length && H[after].start - b < 0.3) { run.push(words[i + 1]); b = H[after].end; }
    }
    lay(run, a, Math.max(b, a + 0.05 * run.length), voice);
  }
  let t = from; // forward only, whatever was typed
  for (const w of words) { w.start = Math.max(t, w.start); w.end = t = Math.max(w.start + 0.01, w.end); }
}
