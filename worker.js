// Cloudflare Worker: serves the app (static assets) and turns one short audio chunk into timed words.
const LANGS = ['vi', 'en'];
const MAX = 3_000_000; // base64 characters, about 70 s of 16 kHz mono WAV; the app sends 30 s chunks
const fail = (status, error) => Response.json({ error }, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/transcribe') return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return fail(405, 'Chỉ nhận POST.');
    // shortcut: only stops other websites from using the endpoint, add a login or rate limit before sharing the link widely
    if (request.headers.get('origin') !== url.origin) return fail(403, 'Không được phép.');
    if (+request.headers.get('content-length') > MAX) return fail(413, 'Đoạn âm thanh quá dài.');
    const audio = await request.text(); // already base64: encoding it here would eat the free plan's 10 ms of CPU
    if (!audio || audio.length > MAX) return fail(400, 'Âm thanh không hợp lệ.');
    const language = url.searchParams.get('lang');
    try {
      const out = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
        audio, vad_filter: true, condition_on_previous_text: false, ...(LANGS.includes(language) && { language })
      });
      return Response.json({ words: (out.segments || []).flatMap(s => s.words || []) });
    } catch (e) {
      console.error(e.message);
      return /neurons|allocation|4006/i.test(e.message)
        ? fail(429, 'Đã hết lượt nhận dạng miễn phí hôm nay, hãy thử lại vào ngày mai.')
        : fail(502, 'Dịch vụ nhận dạng đang lỗi, hãy thử lại.');
    }
  }
};
