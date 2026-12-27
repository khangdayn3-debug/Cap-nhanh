// Google's Gemini, called straight from this device with the user's own key: hears the words, and chooses screens and emphasis.
import { RATE } from './lib/media.js';
import { chunksToWords, wavFile } from './lib/speech.js';
import { splitAudio } from './transcribe.js';
import { base64 } from './lib/core.js';

const LANG = { vi: ['vi-VN'], en: ['en-US'] };
const problem = (message, more) => Object.assign(new Error(message), more);

/** One request; returns the text parts of the answer: [{ text, annotations }]. */
async function ask(key, body, signal) {
  if (!key) throw problem('Cần khóa Gemini (miễn phí) để dùng.', { key: true });
  for (let tries = 0; ; tries++) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ store: false, ...body })
    }).catch(e => { if (signal.aborted) throw e; return null; });
    if (res?.ok) return ((await res.json()).steps || []).filter(s => s.type === 'model_output').flatMap(s => s.content || []).filter(c => c.type === 'text');
    if ((!res || res.status >= 500) && tries < 2) { await new Promise(r => setTimeout(r, 1000 * (tries + 1))); continue; }
    if (!res) throw problem('Mất kết nối tới Gemini.');
    const answer = await res.json().catch(() => null), { message = '', details = [] } = [answer].flat()[0]?.error || {};
    if (res.status === 401 || details.some(d => d.reason === 'API_KEY_INVALID')) throw problem('Khóa Gemini không đúng.', { key: true });
    if (res.status === 429) throw problem('Gemini hết lượt miễn phí. Thử lại sau một phút, hoặc đổi sang khóa của dự án Google khác.', { busy: true });
    throw problem(`Gemini lỗi ${res.status}: ${message.slice(0, 160)}`);
  }
}

/** The answer's words with their times. Punctuation comes from the running text; an entry of several words shares its time by length. */
export function wordsOf({ text = '', annotations = [] }) {
  let from = 0;
  return annotations.filter(a => a.type === 'word_info' && a.text?.trim()).flatMap(a => {
    const said = a.text.trim(), at = text.indexOf(said, from);
    let whole = said;
    if (at >= 0) { from = at + said.length + text.slice(at + said.length).search(/\s|$/); whole = text.slice(at, from); }
    const parts = whole.normalize('NFC').split(/\s+/), start = parseFloat(a.start_offset ?? 0), end = parseFloat(a.end_offset ?? a.start_offset ?? 0);
    const step = (end - start) / parts.join('').length;
    let t = start;
    return parts.map(p => ({ text: p, timestamp: [t, t += p.length * step] }));
  });
}

/** Returns [{ uid, text, start, end }], like transcribe(). Five minutes per request, to spend few of the day's requests. */
export async function hearWithGemini(samples, lang, key, onProgress, signal) {
  const parts = splitAudio(samples, RATE, 300), found = [];
  for (const [n, [a, b]] of parts.entries()) {
    onProgress(n / parts.length || null);
    const answer = await ask(key, {
      model: 'gemini-transcribe-1',
      input: [{ type: 'audio', data: await base64(wavFile(samples.subarray(a, b), RATE, 'a.wav')), mime_type: 'audio/wav' }],
      generation_config: { transcription_config: { language_codes: LANG[lang] || [], mode: { type: 'verbatim', timestamp_granularities: ['word'] } } }
    }, signal);
    found.push(...answer.flatMap(wordsOf).map(w => ({ ...w, timestamp: w.timestamp.map(t => t + a / RATE) })));
  }
  return chunksToWords(found, samples.length / RATE);
}

/** Answers `text` following `system`. */
export const writeWithGemini = async (key, system, text, signal) =>
  (await ask(key, { model: 'gemini-3.5-flash-lite', system_instruction: system, input: text }, signal)).map(c => c.text).join('').trim();
