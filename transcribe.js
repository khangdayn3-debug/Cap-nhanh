// Sends the sound (never the picture) to the Worker in short chunks and joins the timed words.
import { RATE } from './lib/media.js';
import { chunksToWords, wavFile } from './lib/speech.js';
import { base64, call } from './lib/core.js';

/** Cuts samples into [from, to] pieces of at most `seconds`, each cut at the quietest moment of its last 6 s so words stay whole. */
export function splitAudio(samples, rate = RATE, seconds = 30) {
  const max = seconds * rate, back = 6 * rate, win = Math.round(rate / 10), out = [];
  let from = 0;
  while (samples.length - from > max) {
    let cut = from + max, best = Infinity;
    for (let a = from + max - back; a + win <= from + max; a += win) {
      let e = 0;
      for (let i = a; i < a + win; i++) e += samples[i] * samples[i];
      if (e < best) { best = e; cut = a + (win >> 1); }
    }
    out.push([from, cut]);
    from = cut;
  }
  out.push([from, samples.length]);
  return out;
}

async function send(samples, lang, signal) {
  const body = await base64(wavFile(samples, RATE, 'a.wav'));
  for (let tries = 0; ; tries++) {
    const res = await fetch('/api/transcribe?lang=' + lang, { method: 'POST', body, signal })
      .catch(e => { if (signal.aborted) throw e; return null; });
    if (res?.ok) return (await res.json()).words;
    if ((!res || res.status >= 500) && tries < 2) { await new Promise(r => setTimeout(r, 1000 * (tries + 1))); continue; }
    if (res?.status === 429) throw Object.assign(new Error('Hết lượt trên mạng tới 7 giờ sáng. Có thể dùng Gemini thay thế, cần một khóa miễn phí.'), { spent: true });
    throw new Error(res ? (await res.json().catch(() => ({}))).error || 'Máy chủ lỗi ' + res.status : 'Mất kết nối mạng.');
  }
}

/** The same, heard by the iPhone itself. */
const hearHere = async (samples, lang) => (await call('words', { data: await base64(new Blob([samples])), kind: lang })).words;

/** Returns [{ uid, text, start, end }]. Up to three chunks are on their way at once, or one after the other when the phone does it itself (`here`). */
export async function transcribe(samples, lang, onProgress, signal, here = false) {
  const parts = splitAudio(samples), found = [];
  let next = 0, done = 0;
  const lane = async () => {
    while (next < parts.length) {
      signal.throwIfAborted();
      const n = next++, [a, b] = parts[n];
      found[n] = (await (here ? hearHere : send)(samples.subarray(a, b), lang, signal))
        .map(w => ({ text: w.word, timestamp: [w.start + a / RATE, w.end + a / RATE] }));
      onProgress(++done / parts.length);
    }
  };
  try { await Promise.all(here ? [lane()] : [lane(), lane(), lane()]); } finally { if (here) call('rest').catch(() => {}); }
  return chunksToWords(found.flat(), samples.length / RATE);
}
