// Caption cues and the canvas renderer. The preview and the MP4 export both call drawCaption, so they match.
import { drawStory, bakeStory, still, faceOf } from './story.js';
import { match, sync } from './sync.js';
import * as rules from './lib/rules/phrase-rules.js';
export const Rules = globalThis.AutoSubPhraseRules || rules['default']; // a plain script in the browser, CommonJS in Node

export const STYLES = {
  story: { name: 'Kể chuyện', story: true }, // laid out by story.js; perCue does not apply
  karaoke: { name: 'Karaoke', outline: true },
  box: { name: 'Hộp màu', outline: true, box: true },
  panel: { name: 'Nền tối', panel: true },
  pop: { name: 'Bật từng từ', outline: true, reveal: true },
  clean: { name: 'Tối giản', plain: true }
};
export const defaults = () => ({ style: 'story', size: 84, y: 70, perCue: 4, face: 'pinyon', leadFace: 'grot', accent: '#ffd400', lead: '#ffffff', key: '', flat: false, upper: false, glow: 0, autoZoom: true, sfx: false, sfxKey: 'auto', sfxLead: 'auto', shape: '9:16', behind: false, deep: 40 });
export const langOf = words => /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i.test(words.map(w => w.text).join(' ')) ? 'vi' : 'en';

// Common Vietnamese compounds the shared lexicon lacks. shortcut: a hand list, use a real word segmenter if cuts still look wrong.
const PAIRS = new Set(('so sánh|nổi bật|hài lòng|cố gắng|bí quyết|lượt xem|gấp đôi|tất cả|mọi người|hôm nay|ngày mai|hôm qua|bây giờ|tại sao|vì sao|' +
  'thật sự|thực sự|đơn giản|phức tạp|nổi tiếng|xây dựng|tạo ra|kiếm tiền|tiền bạc|đầu tư|kinh doanh|bán hàng|quảng cáo|thương hiệu|thị trường|' +
  'cảm giác|cảm thấy|suy nghĩ|quan tâm|chăm sóc|yêu cầu|chuẩn bị|thực hiện|sử dụng|lý do|nguyên nhân|điều kiện|phương pháp|cách thức|' +
  'tình yêu|hôn nhân|cha mẹ|con cái|đàn ông|phụ nữ|tuổi trẻ|trưởng thành|cuộc đời|ước mơ|đam mê|may mắn|khổ đau|vui vẻ|buồn bã|mệt mỏi|' +
  'nghỉ ngơi|ăn uống|tập luyện|giấc ngủ|đẹp trai|xinh đẹp|thông minh|chăm chỉ|lười biếng|trì hoãn|bắt buộc|tự nhiên|bí mật|hoàn hảo|' +
  'hoàn toàn|tuyệt đối|chắc chắn|rõ ràng|đúng đắn|sai trái|bình thường|bình yên|đồng ý|từ chối|tha thứ|buông bỏ|ngừng lại|dừng lại|' +
  'người ta|các bạn|chúng ta|chúng mình|người khác|bản thân|như thế|thế nào|ra sao|vừa rồi|buồn cười|quan hệ|giao thiệp|xã giao|' +
  'xuất phát|vất vả|trả giá|thời hạn|nhẹ nhàng|tạo dựng|giải quyết|tự động|cần phải|có thể|biết được').split('|'));
const plain = w => Rules.norm(w.text);
/** Words that belong together: the shared rules plus PAIRS. */
export function unitsOf(words) {
  const units = Rules.units(words, langOf(words));
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (!next || Rules.clause(w.text) || !PAIRS.has(plain(w) + ' ' + plain(next))) return;
    const clash = units.filter(u => u.first <= i + 1 && u.last >= i);
    if (clash.some(u => u.lexical)) return;
    clash.forEach(u => units.splice(units.indexOf(u), 1));
    units.push({ first: i, last: i + 1, score: 1.8, key: plain(w) + ' ' + plain(next), lexical: true });
  });
  return units.sort((a, b) => a.first - b.first);
}

const SENTENCE_END = /[.!?…]["')\]]?$/;

/**
 * Marks the words that start a cue (`br`), at most `max` words each. Phrases end at pauses and sentence ends, then split
 * evenly so no word is left alone, stepping off a cut that would land inside a compound ("hài | lòng"). Stored on the words, so editing one line never moves words between the others.
 */
export function breakLines(words, max) {
  const lang = langOf(words), inside = new Set(unitsOf(words).flatMap(u => words.slice(u.first + 1, u.last + 1)));
  const phrases = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (!prev || w.start - prev.end > 0.6 || SENTENCE_END.test(prev.text)) phrases.push([]);
    phrases.at(-1).push(w);
    w.br = false;
  });
  for (const p of phrases) {
    const n = Math.ceil(p.length / max);
    p[0].br = true;
    for (let i = 1, prev = 0; i < n; i++) {
      const even = Math.round(i * p.length / n);
      const fits = c => c > prev && c - prev <= max && p.length - c >= n - i && p.length - c <= max * (n - i);
      const cuts = [0, -1, 1, -2, 2].map(d => even + d).filter(fits), whole = cuts.filter(c => !inside.has(p[c]));
      prev = whole.find(c => !Rules.isStop(p[c - 1], lang)) ?? whole[0] ?? cuts[0];
      p[prev].br = true;
    }
  }
  return words;
}

export function makeCues(words) {
  const cues = [];
  for (const w of words) {
    if (w.br || !cues.length) cues.push({ words: [] });
    cues.at(-1).words.push(w);
  }
  cues.forEach((c, i) => {
    c.start = c.words[0].start;
    c.end = Math.min(c.words.at(-1).end + 0.4, cues[i + 1]?.words[0].start ?? Infinity); // linger briefly, never overlap
  });
  return cues;
}

/** What holds for a whole caption and is kept on each of its words: turned off, how far it was dragged, in frame widths and heights, how much it was enlarged, and whether it is one row or a stack of them. */
export const marksOf = ({ off, dx, dy, zoom, single, upright }) => ({ off, dx, dy, zoom, single, upright });
const FLAGS = ['br', 'b', 'planned']; // starts of a cue, a story screen; set by the current planner
/**
 * Words for an edited cue: those that stay keep their time and look, the others get the time in between.
 * With `marks`, *asterisks* around words set the emphasis; without, it is left as it was.
 */
export function retime(old, text, marks) {
  let open = false;
  const parts = text.split(/\s+/).map(raw => {
    const stars = raw.match(/\*+/g) || [], em = open || stars.length > 0;
    if (stars.length % 2) open = !open;
    return { text: marks ? raw.replaceAll('*', '') : raw, ...(marks && { em }) };
  }).filter(p => p.text);
  const at = match(parts, old), was = i => old[at[i]] || parts.length === old.length && old[i];
  const out = parts.map((p, i) => ({ ...was(i), ...p, ...marksOf(old[0]) }));
  sync(out, old, undefined, old[0].start, old.at(-1).end);
  if (out.length) for (const w of old) for (const f of FLAGS) if (w[f]) {
    out.reduce((a, x) => Math.abs(x.start - w.start) < Math.abs(a.start - w.start) ? x : a)[f] = true;
  }
  return out;
}

/**
 * Where a caption starts, and whether it stands behind the person: there its last line dips behind the head (cue.head, 0 to 1)
 * by `deep`. Without room for that above the head it stays in front, at its usual place.
 */
export function place(H, s, cue, height, px) {
  const edge = H * 0.04;
  if (cue.head < 1) {
    const top = cue.head * H + px * 0.7 * s.deep / 100 - height;
    if (top >= edge) return { top, behind: true };
    if (edge + height - cue.head * H <= px * 0.45) return { top: edge, behind: true };
  }
  return { top: Math.max(edge, Math.min(H - edge - height, H * s.y / 100 - height / 2)), behind: false };
}

/** How far a caption was dragged from its usual place, in pixels. The box around it stays inside the frame. */
export function dragged(W, H, cue, left, right, top, bottom) {
  const { dx = 0, dy = 0 } = cue.words[0], hold = (d, least, most) => Math.max(Math.min(0, least), Math.min(Math.max(0, most), d));
  return { x: hold(dx * W, -left, W - right), y: hold(dy * H, -top, H - bottom) };
}

/** Captions can be turned off one by one; every word of such a caption carries the mark. */
export const isOff = cue => !!cue.words[0].off;

/** Draws what is said at t and returns the box of every word, so that a tap can pick one. person() is asked for the shape of the speaker when they stand in front. */
/** The picture of the captions stays as it is at t. */
export const resting = (t, cue, s) => !cue || isOff(cue) || !!STYLES[s.style].story && !cue.behind && still(t, cue);
export function drawCaption(ctx, W, H, t, cues, s, person, later) {
  const cue = cues.find(c => t >= c.start && t < c.end);
  if (!cue || isOff(cue)) return [];
  const boxes = (STYLES[s.style].story ? drawStory : drawLines)(ctx, W, H, t, cue, s, later), mask = cue.behind && person?.();
  if (mask) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out'; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mask, 0, 0, W, H);
    ctx.restore();
  }
  return boxes;
}

let sheet = null;
/** A caption as pictures, for the iPhone app to put on the video. */
export function bake(cue, W, H, s) {
  sheet ||= document.createElement('canvas');
  if (sheet.width !== W || sheet.height !== H) { sheet.width = W; sheet.height = H; }
  const ctx = sheet.getContext('2d'), st = STYLES[s.style];
  if (st.story) return bakeStory(ctx, W, H, cue, s);
  const starts = cue.starts || cue.words.map(w => w.start), POP = 0.18, FPS = 60, flips = [];
  const times = [cue.start, ...starts, ...(st.reveal ? starts.flatMap(at => Array.from({ length: Math.ceil(POP * FPS) + 1 }, (_, k) => at + k / FPS)) : [])]; // whatever changes: another word is said, or one is landing
  for (const t of [...new Set(times.map(t => Math.max(t, cue.start)))].sort((a, b) => a - b)) {
    if (t >= cue.end) break;
    ctx.clearRect(0, 0, W, H);
    const boxes = drawLines(ctx, W, H, t + 1e-6, cue, s), px = boxes[0].h / 1.28, pad = px * (s.glow ? 1.4 : 0.6);
    const x = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.x)) - pad)), y = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.y)) - pad));
    const w = Math.min(W, Math.ceil(Math.max(...boxes.map(b => b.x + b.w)) + pad)) - x, h = Math.min(H, Math.ceil(Math.max(...boxes.map(b => b.y + b.h)) + pad)) - y;
    const c = document.createElement('canvas');
    const k = W > 1080 && st.reveal && starts.some(at => t >= at && t < at + POP) ? 1080 / W : 1; // a word that is still landing: a dozen pictures each, which in 4K would fill the memory
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    c.getContext('2d').drawImage(sheet, x, y, w, h, 0, 0, c.width, c.height);
    const url = c.toDataURL();
    c.width = 0;
    if (url !== flips.at(-1)?.picture.url) flips.push({ from: t, picture: { url, x, y, w, h } });
  }
  return { start: cue.start, end: cue.end, behind: cue.behind, x: 0, y: 0, flips };
}

function drawLines(ctx, W, H, t, cue, s) {
  const st = STYLES[s.style], maxW = W * 0.86;
  const starts = cue.starts || cue.words.map(w => w.start), active = starts.findLastIndex(at => t >= at);
  const texts = cue.words.map(w => s.upper ? w.text.toLocaleUpperCase('vi') : w.text);
  const setFont = i => { const f = faceOf(cue.words[i]); ctx.font = f ? `${f.font} ${px * f.size}px "${f.family}"` : `${st.plain ? 700 : 900} ${px}px Cap`; };
  const width = (text, i) => { setFont(i); return ctx.measureText(text).width; };
  const round = (x, y, w, h, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };

  let px = (cue.size = cue.words[0].zoom || 1) * s.size * Math.min(W, H) / 1080;
  const widest = Math.max(...texts.map(width));
  if (widest > maxW) px *= maxW / widest;
  const space = px * 0.28, lineH = px * 1.28;

  const lines = [], boxes = [];
  texts.forEach((text, i) => {
    const w = width(text, i), line = lines.at(-1);
    if (line && line.w + space + w <= maxW) { line.items.push({ text, i, w }); line.w += space + w; }
    else lines.push({ w, items: [{ text, i, w }] });
  });
  const blockH = lines.length * lineH;
  const { top, behind } = place(H, s, cue, blockH, px);
  cue.behind = behind;
  const wide = Math.max(...lines.map(l => l.w)), by = cue.by = dragged(W, H, cue, (W - wide) / 2, (W + wide) / 2, top, top + blockH);

  ctx.save();
  ctx.translate(by.x, by.y);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  if (st.panel) {
    const w = wide + px * 0.9;
    round((W - w) / 2, top - px * 0.18, w, blockH + px * 0.36, px * 0.3, 'rgba(0,0,0,.68)');
  }
  lines.forEach((line, row) => {
    let x = (W - line.w) / 2;
    const y = top + (row + 0.5) * lineH;
    for (const { text, i, w } of line.items) {
      const cx = x + w / 2, on = i === active, boxed = st.box && on, { color } = cue.words[i];
      boxes.push({ word: cue.words[i], x: x + by.x, y: y - lineH / 2 + by.y, w, h: lineH });
      x += w + space;
      if (st.reveal && i > active) continue;
      ctx.save();
      setFont(i);
      ctx.translate(cx, y);
      if (st.reveal && on) { // quick overshoot as the word lands
        const p = Math.min(1, (t - starts[i]) / 0.18), k = 0.6 + 0.4 * p + 0.18 * Math.sin(p * Math.PI);
        ctx.scale(k, k);
      }
      ctx.fillStyle = boxed ? s.accent : color || (on && !st.plain ? s.accent : s.lead);
      if (s.glow) { // under the outline, so the letters stay crisp
        ctx.save();
        ctx.shadowColor = ctx.fillStyle; ctx.globalAlpha = s.glow / 100;
        for (const blur of [1.1, 0.4]) { ctx.shadowBlur = px * blur; ctx.fillText(text, 0, 0); }
        ctx.restore();
      }
      if (boxed) round(-w / 2 - px * 0.14, -lineH * 0.47, w + px * 0.28, lineH * 0.94, px * 0.2, color || s.accent);
      if (st.plain) { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = px * 0.18; ctx.shadowOffsetY = px * 0.04; }
      if (st.outline && !boxed) { ctx.lineWidth = px * 0.17; ctx.strokeStyle = '#000'; ctx.strokeText(text, 0, 0); }
      ctx.fillStyle = boxed ? '#111' : color || (on && !st.plain ? s.accent : s.lead);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  });
  ctx.restore();
  return boxes;
}
