// Cloudflare Worker: serves the app (static assets), turns one short audio chunk into timed words, and art-directs a transcript.
import { ROWS, KEYS, FIXES } from './prompt.js';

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

async function askFree(env, system, text) {
  const out = await env.AI.run('@cf/google/gemma-4-26b-a4b-it', {
    messages: [{ role: 'system', content: system }, { role: 'user', content: text }], temperature: 0.2, max_tokens: 3000,
    chat_template_kwargs: { enable_thinking: false } // thinking takes 45 s and can use up every token before the answer
  });
  return (out.response ?? out.choices?.[0]?.message?.content ?? '').trim();
}

async function askOpenAI(env, system, text, effort = 'low') {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.OPENAI_API_KEY.trim(), 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-6.2-sol', instructions: system, input: text, reasoning: { effort }, max_output_tokens: 8000, store: false }),
    signal: AbortSignal.timeout(60_000)
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`OpenAI ${res.status} ${out.error?.code || out.error?.type || ''}`), { status: res.status, code: out.error?.code });
  const answer = (out.output || []).flatMap(o => o.type === 'message' ? o.content : []).map(c => c.text || '').join('').trim();
  if (!answer || out.status !== 'completed') throw new Error('OpenAI answer ' + out.status);
  return answer;
}

/** Why OpenAI cannot be used for this request, or '' when it can. */
function refusal(env, pass) {
  if (!env.OPENAI_API_KEY) return 'máy chủ chưa có OPENAI_API_KEY';
  if (!env.APP_PASSWORD?.trim()) return 'máy chủ chưa có APP_PASSWORD'; // without it anyone with the link could spend the owner's money
  return pass === encodeURIComponent(env.APP_PASSWORD.trim()) ? '' : 'sai mật khẩu';
}
function explain(e) {
  if (e.status === 401) return 'key OpenAI không đúng';
  if (/quota|credit|billing|spend_limit|usage_limit/.test(e.code)) return `tài khoản OpenAI hết tiền hoặc chạm giới hạn chi tiêu (${e.code})`;
  if (e.status === 429) return `OpenAI đang giới hạn lượt gọi (${e.code || 429})`;
  if (e.status === 403 || e.status === 404) return 'key OpenAI không được phép dùng mô hình này';
  return e.name === 'TimeoutError' ? 'OpenAI trả lời quá lâu' : 'OpenAI đang lỗi';
}

const CORE = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/u, core = word => word.normalize('NFC').match(CORE)?.[0] || '';
/** Puts "misheard | corrected" lines into the words. The number of words never changes, so their times stay right. */
export function correct(words, answer) {
  const out = [...words], same = (a, b) => core(a).toLowerCase() === core(b).toLowerCase();
  for (const line of answer.split('\n')) {
    const [from, to] = line.split('|').map(x => x.trim().split(/\s+/));
    if (!to || from.length !== to.length || ![...from, ...to].every(core)) continue;
    for (let i = 0; i + from.length <= words.length; i++) {
      if (from.every((x, k) => same(x, words[i + k]))) to.forEach((x, k) => { if (!same(x, words[i + k])) out[i + k] = words[i + k].normalize('NFC').replace(CORE, () => core(x)); });
    }
  }
  return out;
}

/**
 * { text: the transcript as screens (paragraphs) of rows (lines), keys: { screen index: [score 2-3, phrase to enlarge] },
 *   words: the transcript with misheard words corrected (OpenAI only), note: why OpenAI was not used although a password came along }
 */
async function direct(env, text, pass) {
  if (!text.trim() || text.length > MAX_TEXT) return fail(400, 'Lời không hợp lệ.');
  let note = pass ? refusal(env, pass) : '';
  if (pass && !note) {
    try {
      const said = text.trim().split(/\s+/), words = correct(said, await askOpenAI(env, FIXES, text));
      return Response.json({ ...await plan((...a) => askOpenAI(env, ...a), words.join(' ')), words });
    } catch (e) { console.error(e.message); note = explain(e); }
  }
  return Response.json({ ...await plan((...a) => askFree(env, ...a), text), note });
}

async function plan(ask, text) {
  const screens = (await ask(ROWS, text)).split(/\n\s*\n/);
  const answer = await ask(KEYS, screens.map((s, i) => `${i + 1}. ${s.replace(/\s+/g, ' ')}`).join('\n'), 'medium');
  const keys = {};
  for (const [, n, score, phrase] of answer.matchAll(/^\s*(\d+)\s*\|\s*([23])\s*\|\s*(.+?)\s*$/gm)) keys[n - 1] = [+score, phrase];
  return { text: screens.join('\n\n'), keys };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/transcribe', '/api/direct'].includes(url.pathname)) return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return fail(405, 'Chỉ nhận POST.');
    // shortcut: only stops other websites from using the free quota, add a rate limit before sharing the link widely
    if (request.headers.get('origin') !== url.origin) return fail(403, 'Không được phép.');
    if (+request.headers.get('content-length') > MAX) return fail(413, 'Dữ liệu quá dài.');
    const body = await request.text(); // audio is already base64: encoding it here would eat the free plan's 10 ms of CPU
    try {
      return url.pathname === '/api/direct' ? await direct(env, body, request.headers.get('x-pass')) : await transcribe(env, body, url.searchParams.get('lang'));
    } catch (e) {
      console.error(e.message);
      return /neurons|allocation|4006/i.test(e.message)
        ? fail(429, 'Đã hết lượt miễn phí hôm nay, hãy thử lại vào ngày mai.')
        : fail(502, 'Dịch vụ AI đang lỗi, hãy thử lại.');
    }
  }
};
