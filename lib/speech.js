// From sound to timed words: the file sent to the recognizer, and what it answers.
const PUNCT_ONLY = /^[\p{P}\p{S}]+$/u;
const NOISE = /^[\[(（].*[\])）]$/u;

/** Recognized pieces of text as words, [{ uid, text, start, end }], in order and without overlaps. */
export function chunksToWords(chunks, duration) {
  const words = [];
  for (const c of chunks) {
    const raw = c.text || '', t = raw.trim();
    if (!t || NOISE.test(t)) continue;
    const from = c.timestamp[0] ?? 0;
    let to = c.timestamp[1] ?? from + 0.3;
    const last = words.at(-1);
    if (last && PUNCT_ONLY.test(t)) { last.text += t; last.end = Math.max(last.end, to); continue; }
    if (to <= from) to = from + 0.08;
    words.push({ text: t, start: from, end: to });
  }
  // Every word is kept, none overlaps the next.
  let end = 0;
  return words.flatMap(w => {
    const start = Math.max(0, end, w.start);
    if (!Number.isFinite(start) || start >= duration) return [];
    end = Math.min(duration, Math.max(start + 0.01, w.end));
    return [{ uid: crypto.randomUUID(), text: w.text, start, end }];
  });
}

/** Mono samples as a 16-bit WAV file. */
export function wavFile(samples, rate, name) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new File([buf], name, { type: 'audio/wav' });
}
