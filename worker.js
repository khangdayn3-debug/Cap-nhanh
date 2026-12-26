// Cloudflare Worker: serves the app (static assets), turns one short audio chunk into timed words, and art-directs a transcript.
import { DIRECTOR } from './prompt.js';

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

async function direct(env, text, model) {
  if (!text.trim() || text.length > MAX_TEXT) return fail(400, 'Lời không hợp lệ.');
  const out = await env.AI.run(model, {
    messages: [{ role: 'system', content: DIRECTOR }, { role: 'user', content: text }], temperature: 0.2, max_tokens: 6000, chat_template_kwargs: { enable_thinking: false }, ...(model.includes('gpt-oss') && { reasoning_effort: 'low' })
  });
  return Response.json({ text: out.response ?? out.choices?.[0]?.message?.content ?? '' });
}

const TEST = ['@cf/aisingapore/gemma-sea-lion-v4-27b-it', '@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/zai-org/glm-5.3-flash', '@cf/openai/gpt-oss-120b'];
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
      return url.pathname === '/api/direct' ? await direct(env, body, TEST[url.searchParams.get('m')] || TEST[0]) : await transcribe(env, body, url.searchParams.get('lang'));
    } catch (e) {
      console.error(e.message);
      return /neurons|allocation|4006/i.test(e.message)
        ? fail(429, 'Đã hết lượt miễn phí hôm nay, hãy thử lại vào ngày mai.')
        : fail(502, 'Dịch vụ AI đang lỗi, hãy thử lại. ' + e.message);
    }
  }
};
