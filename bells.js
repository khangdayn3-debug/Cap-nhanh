// Sounds for the captions, made here so they are free to use and need no download. An emphasis gets a swell of air into
// something bright, a figure a stronger one, the plain words a soft tap. Or the user gives a word a sound of their choice (`word.sfx`).
import { isOff } from './captions.js';
import { peaksOf } from './strip.js';
import { KIT } from './kit.js';
import { KINDS } from './transitions.js';

const RATE = 48000;
/** `hit`: seconds into the sound at which the word shows. `for`: the words it is given to by itself, in turns. */
export const BELLS = {
  ting: { name: 'Ting lấp lánh', hit: 0.4, long: 1, for: 'key' },
  punch: { name: 'Vút bụp', hit: 0.32, long: 0.8, for: 'key' },
  chime: { name: 'Chuông ngân', hit: 0.25, long: 1.2, for: 'key' },
  glow: { name: 'Dâng sáng', hit: 0.5, long: 1.1, for: 'key' },
  count: { name: 'Ting con số', hit: 0.45, long: 1.25 },
  sweep: { name: 'Lướt gió', hit: 0.3, long: 0.6 },
  pop: { name: 'Bóp nhẹ', hit: 0.02, long: 0.3, for: 'lead' },
  tick: { name: 'Tách', hit: 0.02, long: 0.3, for: 'lead' },
  drop: { name: 'Giọt nước', hit: 0.02, long: 0.4, for: 'lead' },
  type: { name: 'Gõ phím', hit: 0.02, long: 0.3, for: 'lead' },
  ...Object.fromEntries(Object.values(KINDS).map(({ sound: { media, ...about } }) => [media, about])) // those of the transitions
};
const turns = kind => Object.keys(BELLS).filter(id => BELLS[id].for === kind), KEYS = turns('key'), LEADS = turns('lead');
const FIGURE = /\d|^(triệu|tỷ|tỉ|nghìn|ngàn|trăm|million|billion|thousand|hundred|percent)$/i;
const APART = 1.5, ASIDE = 0.6; // seconds between two sounds of a kind, and between a tap and anything else

/** What a sentence is about, told by its words alone: for when no AI has read it. The first that fits counts. */
export const TOPICS = Object.entries({
  'notification-failure-fall': 'thất bại|thua lỗ|phá sản|mất trắng|mất hết|mất tiền|mất khách|ế khách|sụp đổ',
  'notification-error-clear': 'sai lầm|cái sai|đi sai|làm sai|hiểu sai|sai rồi|sai|lỗi|nhầm',
  'notification-alert-clear': 'cảnh báo|nguy hiểm|cẩn thận|coi chừng|lưu ý|chú ý|rủi ro|lừa đảo',
  'faller-1s-soft': 'đi xuống|giảm sút|tụt|suy giảm|giảm',
  'money-coin-stack': 'tiết kiệm|tích lũy|tích luỹ|đầu tư|tiền lãi',
  'money-register': 'kiếm tiền|kiếm được|doanh thu|lợi nhuận|thu nhập|bán hàng|chốt đơn|bán được|báo giá|giá chỉ|giá bán|mức giá|triệu đồng|tỷ đồng|tiền bạc|tiền',
  'data-countup-short': 'phần trăm|tăng trưởng|tăng gấp|tăng|gấp đôi|gấp ba',
  'notification-success-chime': 'thành công|chính xác|hoàn thành|đạt được|hiệu quả|chuẩn rồi|đúng rồi',
  'celebration-applause-small': 'chúc mừng|cảm ơn|cám ơn|tự hào',
  'notification-message-in-clear': 'nhắn tin|tin nhắn|liên hệ|bình luận|inbox|comment',
  'phone-vibrate-table': 'điện thoại|gọi điện|cuộc gọi|gọi ngay|số máy',
  'mechanical-shutter-heavy': 'chụp ảnh|chụp hình|quay phim|quay video|hình ảnh|tấm ảnh|tấm hình|camera',
  'keyboard-typing-quick-short': 'gõ|máy tính|phần mềm|lập trình|đánh máy',
  'writing-pen-write': 'viết|ghi chép|ghi lại|hợp đồng|kế hoạch|bản vẽ|thiết kế',
  'impact-medium-firm': 'xây dựng|xây nhà|thi công|công trình|sửa chữa|sửa nhà|đập|đổ bê tông|móng nhà',
  'props-doorbell': 'ngôi nhà|căn nhà|về nhà|tổ ấm|gõ cửa',
  'time-clock-fast': 'thời gian|nhanh chóng|gấp rút|trễ|chờ đợi|hạn chót|tiến độ',
  'mechanical-lock-heavy': 'chìa khóa|chìa khoá|an toàn|bảo mật|chắc chắn|bảo hành',
  'boom-hit-soft': 'quan trọng nhất|sự thật|bất ngờ|không ngờ|khủng khiếp|sốc',
  'shimmer-medium-sparkle': 'bí quyết|bí mật|cái tip|mẹo|tuyệt vời|hoàn hảo|sang trọng|đẹp|hạnh phúc|ước mơ',
  'tone-ding-high': 'ý tưởng|nhớ là|hãy nhớ|điều đầu tiên|câu trả lời|giải pháp',
  'whoosh-medium-soft': 'tiếp theo|bắt đầu|thay đổi|chuyển sang|thế rồi|cuối cùng'
}).map(([id, says]) => [id, says.split('|')]);
const bare = text => text.toLowerCase().normalize('NFC').replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
/** { w, id }: the word that tells what these words are about and the sound for it, or undefined. */
export function guess(words) {
  const said = ' ' + words.map(w => bare(w.text)).join(' ') + ' ';
  for (const [id, says] of TOPICS) for (const s of says) {
    const at = said.indexOf(` ${s} `);
    if (at >= 0 && !/ (không|chẳng|chưa|đừng|đâu có)$/.test(said.slice(0, at))) return { w: words[said.slice(0, at + 1).split(' ').length - 2], id };
  }
}
/** Notes on the words the sounds an AI chose for these captions: `picks` are [number of the caption, phrase, sound]. */
export function settle(cues, picks) {
  for (const c of cues) for (const w of c.words) w.fit = undefined;
  for (const [n, phrase, sound] of picks) {
    const ws = cues[n - 1]?.words, look = phrase.split(/\s+/).map(bare).join(' ');
    if (!ws || !SOUNDS.has(sound) || ws.some(w => w.fit)) continue;
    const i = ws.findIndex((_, i) => (ws.slice(i).map(w => bare(w.text)).join(' ') + ' ').startsWith(look + ' '));
    (ws[i] || ws.find(w => w.em) || ws[0]).fit = 'kit:' + sound;
  }
}
const SOUNDS = new Set(Object.values(KIT).flat().map(k => k[0]));

/**
 * The sounds for these captions: [{ auto, by, at, from, to, media, vol }]. `auto` is the time of the word in the video, which stays the same
 * however it is cut; `by` what it was asked for with, after a ~ when for all words of its kind. `about(id)` gives { media, hit, long, vol } of a sound, or null when it is gone.
 */
export function ring(cues, { sfx, sfxKey = 'auto', sfxLead = 'auto' }, about) {
  const found = [], smart = sfxKey === 'auto', read = cues.some(c => c.words.some(w => w.read)); // read: an AI has been through it, and left silent what needs no sound
  let topic = null, since = 0;
  for (const c of cues) {
    if (isOff(c)) continue;
    const all = c.words, add = (w, by, rank, ids) => found.push({ w, by, rank, ids, t: c.at?.[all.indexOf(w)] ?? c.starts?.[all.indexOf(w)] ?? w.start });
    all.forEach((w, i) => { if (w.sfx && w.sfx !== 'none' && all[i - 1]?.sfx !== w.sfx) add(w, w.sfx, 0, [w.sfx]); }); // words chosen together sound once
    if (!sfx) continue;
    const n = all.find(w => FIGURE.test(bare(w.text))), key = c.parts ? all.filter(w => w.em || w === n) : [n || all[0]], lead = c.parts ? all.filter(w => !key.includes(w)) : [];
    const give = (ws, w, by, rank, ids) => { if (ws.length && by !== 'none' && ws.every(w => !w.sfx)) by === 'auto' || by === 'turns' ? add(w, by, rank, ids) : add(w, '~' + by, rank, [by]); };
    if (smart && all.every(w => !w.sfx)) {
      const at = w => c.at?.[all.indexOf(w)] ?? c.start, says = !read && guess(all), fit = all.find(w => w.fit), g = read ? fit && { w: fit, id: fit.fit } : says && (says.id !== topic || at(says.w) - since > 8) && { w: all.indexOf(n) > all.indexOf(says.w) ? n : says.w, id: 'kit:' + says.id }; // "giá chỉ 5 tỷ": on the figure
      if (g) { add(g.w, 'auto', 1, [g.id]); topic = says?.id; since = at(g.w); }
      if (g || read) { if (!g || g.w !== lead[0]) give(lead, lead[0], sfxLead, 3, LEADS); continue; }
    }
    give(key, n || key[0], sfxKey, n ? 1 : 2, n ? ['count'] : c.parts ? KEYS : ['sweep']);
    give(lead, lead[0], sfxLead, 3, LEADS);
  }
  const kept = [], tap = f => f.rank === 3, clear = (k, f) => Math.abs(k.t - f.t) >= (tap(k) !== tap(f) || !k.rank ? ASIDE : APART);
  for (const f of found.sort((a, b) => a.rank - b.rank || a.t - b.t)) if (!f.rank || kept.every(k => clear(k, f))) kept.push(f); // what was chosen by hand always sounds
  let last = null;
  const out = kept.sort((a, b) => a.t - b.t).flatMap(({ w, by, ids, t }) => {
    let i = Math.round(w.start * 100) % ids.length; // from the word, so that a change elsewhere leaves it alone
    if (ids[i] === last) i = (i + 1) % ids.length;
    const s = about(last = ids[i]);
    if (!s) return [];
    const from = Math.max(0, s.hit - t);
    return [{ auto: w.start, by, at: t - s.hit + from, from, to: s.long, media: s.media, vol: s.vol, t }];
  });
  out.forEach((b, i) => { // one after the other on their row: a tail makes way for the next swell, never a hit
    const a = out[i - 1], over = a ? a.at + a.to - a.from - b.at : 0;
    if (over <= 0) return;
    const cut = Math.max(b.at, Math.min(a.t + 0.25, b.t - 0.02, b.at + over));
    a.to = a.from + cut - a.at; b.from += cut - b.at; b.at = cut;
  });
  return out.filter(p => p.to > p.from).map(({ t, ...p }) => p);
}
/** What ring() needs to know of a sound: its loudest moment falls on the word. */
export function aboutBell(id) { const b = BELLS[id]; return b && { media: id, hit: b.hit, long: b.long, vol: 1 }; }
/** The same for a sound of the user, from its `peaks`, `rate` a second. A long run-up is cut. */
export function hitOf(peaks, rate) { const top = Math.max(...peaks) * 0.8, i = Array.from(peaks).findIndex(p => p >= top); return i > 0 ? (i + 0.5) / rate : 0; }

/* ---------- the sounds ---------- */
/** Air: noise through a band that slides from `low` to `high` Hz, swelling up to `top` seconds and gone `fall` later. */
function air(out, top, fall, low, high, loud) {
  let seed = 1, a = 0, b = 0;
  for (let i = 0; i < Math.min(out.length, (top + fall) * RATE); i++) {
    const t = i / RATE, x = Math.min(1, t / top), f = 2 * Math.sin(Math.PI * low * (high / low) ** x / RATE);
    seed = seed * 48271 % 2147483647;
    b += f * (seed / 1073741823.5 - 1 - b * 0.9 - a); a += f * b;
    out[i] += loud * b * (t < top ? x ** 2.5 : Math.max(0, 1 - (t - top) / fall) ** 2);
  }
}
/** A pure tone that comes in over `rise` seconds and dies away, a tenth left after `fall`. */
function tone(out, at, hz, rise, fall, loud) {
  for (let i = Math.max(0, Math.ceil(at * RATE)); i < out.length; i++) {
    const t = i / RATE - at;
    out[i] += loud * Math.sin(2 * Math.PI * hz * t) * (t < rise ? (t / rise) ** 2 : 10 ** ((rise - t) / fall));
  }
}
/** A tone that slides from one pitch to another in `slide` seconds and dies away. */
function bend(out, at, f0, f1, slide, fall, loud) {
  let phase = 0;
  for (let i = Math.max(0, Math.round(at * RATE)); i < out.length; i++) {
    const t = i / RATE - at;
    phase += 2 * Math.PI * f0 * (f1 / f0) ** Math.min(1, t / slide) / RATE;
    out[i] += loud * Math.sin(phase) * Math.min(1, t / 0.002) * 10 ** (-t / fall);
  }
}
/** Crackle: noise that holds each value for 1 to `rough` samples, dying away, a tenth left after `fall`; with `gate`, broken off and on again as often a second. */
function crackle(out, at, secs, rough, fall, loud, gate) {
  let seed = 7, v = 0, left = 0, on = true;
  const next = () => (seed = seed * 48271 % 2147483647) / 2147483647, start = Math.round(at * RATE);
  for (let i = 0; i < secs * RATE && start + i < out.length; i++) {
    if (gate && i % Math.round(RATE / gate) === 0) on = next() > 0.3;
    if (left-- <= 0) { v = next() * 2 - 1; left = Math.floor(next() * rough); }
    if (on) out[start + i] += loud * v * 10 ** (-i / RATE / fall);
  }
}
const MAKE = {
  'x-glitch'(out) { // torn pieces of hum and static
    crackle(out, 0, 0.46, 5, 1.2, 0.14, 26); crackle(out, 0, 0.46, 70, 1.5, 0.1, 17);
    for (let i = 0; i < 0.46 * RATE; i++) { const t = i / RATE, hz = [62, 124, 62, 93, 310, 62, 186][Math.floor(t * 15)]; out[i] += (t > 0.34 && t < 0.39 ? 0 : 0.09) * Math.sign(Math.sin(2 * Math.PI * hz * t)) * Math.min(1, i / 100); }
  },
  'x-slide'(out, hit) { air(out, hit, 0.34, 220, 800, 0.95); air(out, hit + 0.13, 0.32, 110, 260, 1.6); bend(out, hit, 130, 62, 0.3, 0.6, 0.12); },
  'x-flash'(out, hit) { // the shutter, the thump, the sizzle of the bulb
    bend(out, 0, 2600, 1500, 0.01, 0.02, 0.2); crackle(out, 0, 0.03, 3, 0.02, 0.25);
    crackle(out, hit, 0.45, 2, 0.05, 0.25); crackle(out, hit, 0.4, 5, 0.4, 0.09); bend(out, hit, 190, 70, 0.05, 0.12, 0.45); bend(out, hit, 900, 300, 0.03, 0.05, 0.3);
    tone(out, hit, 6200, 0.01, 0.4, 0.025);
  },
  'x-click'(out, hit) { // down, and up again
    for (const [late, k, low] of [[0, 1, 1], [0.15, 0.7, 0.2]]) { crackle(out, hit + late, 0.02, 2, 0.006, 0.5 * k); bend(out, hit + late, 760, 600, 0.01, 0.018, 0.4 * k * low); bend(out, hit + late, 4300, 3600, 0.006, 0.01, 0.3 * k); }
  },
  ting(out, hit) {
    air(out, hit, 0.22, 900, 5200, 0.1);
    [[0, 1], [0.13, 0.35], [0.24, 0.16], [0.37, 0.07]].forEach(([late, k]) => { // the later ones are the glitter
      tone(out, hit - 0.1 + late, 8161, 0.1, 0.16, 0.035 * k); tone(out, hit - 0.02 + late, 6287, 0.02, 0.2, 0.05 * k); tone(out, hit - 0.01 + late, 4186, 0.01, 0.22, 0.022 * k);
    });
  },
  count(out, hit) {
    air(out, hit, 0.3, 700, 6000, 0.15);
    tone(out, hit - 0.35, 7730, 0.35, 0.2, 0.03);
    for (const [hz, fall, loud] of [[2540, 0.35, 0.05], [4866, 0.4, 0.055], [7730, 0.3, 0.035]]) { tone(out, hit - 0.005, hz, 0.005, fall, loud); tone(out, hit + 0.16, hz, 0.01, fall, loud * 0.25); }
    tone(out, hit - 0.005, 110, 0.01, 0.16, 0.16);
  },
  sweep(out, hit) { air(out, hit, 0.28, 600, 3600, 0.2); },
  punch(out, hit) { air(out, hit, 0.14, 500, 4200, 0.22); bend(out, hit, 320, 80, 0.12, 0.2, 0.2); bend(out, hit, 900, 260, 0.06, 0.12, 0.16); /* a phone plays only this one */ },
  chime(out, hit) {
    air(out, hit, 0.15, 900, 4000, 0.05);
    for (const [late, hz] of [[0, 1658], [0.11, 1970]]) for (const [k, fall, loud] of [[1, 0.5, 0.06], [2, 0.4, 0.035], [3, 0.2, 0.012]]) tone(out, hit + late, hz * k, 0.004, fall, loud);
  },
  glow(out, hit) {
    air(out, hit, 0.2, 500, 7000, 0.1);
    for (const [hz, loud] of [[1270, 0.03], [2540, 0.035], [4866, 0.03], [7730, 0.02]]) tone(out, hit - 0.45, hz, 0.45, 0.25, loud);
    tone(out, hit, 5080, 0.004, 0.35, 0.04);
  },
  pop(out, hit) { bend(out, hit, 380, 950, 0.05, 0.07, 0.2); },
  tick(out, hit) { bend(out, hit, 3200, 2100, 0.01, 0.022, 0.16); bend(out, hit, 900, 700, 0.02, 0.03, 0.08); },
  drop(out, hit) { bend(out, hit, 700, 1700, 0.07, 0.1, 0.13); bend(out, hit + 0.09, 1100, 2300, 0.05, 0.08, 0.05); },
  type(out, hit) { for (const [late, k] of [[0, 1], [0.055, 0.5]]) { bend(out, hit + late, 2600, 1500, 0.008, 0.02, 0.13 * k); bend(out, hit + late, 420, 260, 0.02, 0.05, 0.14 * k); } }
};
const made = new Map();
/** { name, duration, peaks, file } of a sound of ring(), or undefined for any other media. */
export function bellOf(media) {
  if (!BELLS[media] || made.has(media)) return made.get(media);
  const { name, hit, long } = BELLS[media], out = new Float32Array(long * RATE), quiet = 0.03 * RATE;
  MAKE[media](out, hit);
  for (let i = 0; i < quiet; i++) out[out.length - 1 - i] *= i / quiet;
  const data = new DataView(new ArrayBuffer(44 + out.length * 2)), text = (at, s) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); data.setUint32(4, 36 + out.length * 2, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, RATE, true); data.setUint32(28, RATE * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, out.length * 2, true);
  out.forEach((v, i) => data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  made.set(media, { name, duration: long, peaks: peaksOf(out, RATE), file: new File([data], media + '.wav', { type: 'audio/wav' }) });
  return made.get(media);
}
