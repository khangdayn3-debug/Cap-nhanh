// Cloudflare Worker: serves the app (static assets), turns one short audio chunk into timed words, and art-directs a transcript.
import { ROWS, KEYS } from './prompt.js';

const LANGS = ['vi', 'en'];
const MAX = 3_000_000; // base64 characters, about 70 s of 16 kHz mono WAV; the app sends 30 s chunks
const MAX_TEXT = 4000; // characters of transcript per call; the app sends about a minute of speech
const fail = (status, error) => Response.json({ error }, { status });

async function transcribe(env, audio, language) {
  if (!audio || audio.length > MAX) return fail(400, 'Âm thanh không hợp lệ.');
  const out = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
    audio, vad_filter: true, condition_on_previous_text: false, ...(LANGS.includes(language) && { language })
  });
  return Response.json({ words: (out.segments || []).flatMap(s => s.words || []) });
}

async function ask(env, system, text) {
  const out = await env.AI.run('@cf/google/gemma-4-26b-a4b-it', {
    messages: [{ role: 'system', content: system }, { role: 'user', content: text }], temperature: 0.2, max_tokens: 3000,
    chat_template_kwargs: { enable_thinking: false } // thinking takes 45 s and can use up every token before the answer
  });
  return (out.response ?? out.choices?.[0]?.message?.content ?? '').trim();
}

/** The transcript as screens (paragraphs) of rows (lines), the chosen phrases between *asterisks*. */
async function direct(env, text) {
  if (!text.trim() || text.length > MAX_TEXT) return fail(400, 'Lời không hợp lệ.');
  const screens = (await ask(env, ROWS, text)).replaceAll('*', '').split(/\n\s*\n/);
  const answer = await ask(env, KEYS, screens.map((s, i) => `${i + 1}. ${s.replace(/\s+/g, ' ')}`).join('\n'));
  for (const [, n, score, phrase] of answer.matchAll(/^\s*(\d+)\s*\|\s*(\d)\s*\|\s*(.+?)\s*$/gm)) {
    const words = phrase.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (+score < 2 || !screens[n - 1] || words.length > 6) continue;
    screens[n - 1] = screens[n - 1].replace(new RegExp(words.join('\\s+'), 'iu'), m => `\n*${m.replace(/\s+/g, ' ')}*\n`).replace(/\n\s*\n/g, '\n').trim();
  }
  return Response.json({ text: screens.join('\n\n'), dbg: answer });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/transcribe', '/api/direct'].includes(url.pathname)) return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return fail(405, 'Chỉ nhận POST.');
    // shortcut: only stops other websites from using the endpoint, add a login or rate limit before sharing the link widely
    if (request.headers.get('origin') !== url.origin) return fail(403, 'Không được phép.');
    if (+request.headers.get('content-length') > MAX) return fail(413, 'Dữ liệu quá dài.');
    const body = await request.text(); // audio is already base64: encoding it here would eat the free plan's 10 ms of CPU
    try {
      return url.pathname === '/api/direct' ? await direct(env, body) : await transcribe(env, body, url.searchParams.get('lang'));
    } catch (e) {
      console.error(e.message);
      return /neurons|allocation|4006/i.test(e.message)
        ? fail(429, 'Đã hết lượt miễn phí hôm nay, hãy thử lại vào ngày mai.')
        : fail(502, 'Dịch vụ AI đang lỗi, hãy thử lại.');
    }
  }
};
