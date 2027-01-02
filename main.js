import './style.css';
import '@fontsource/arimo/700.css';
import '@fontsource/pinyon-script/400.css';
import '@fontsource/hanken-grotesk/900.css';
import '@fontsource/playfair-display/700-italic.css';
import '@fontsource/great-vibes/400.css';
import { probe, extractAudio, exportMp4, outputSize, thumbsOf, RATE } from './lib/media.js';
import { transcribe } from './transcribe.js';
import { hearWithGemini, writeWithGemini } from './gemini.js';
import { direct, score } from './prompt.js';
import { STYLES, defaults, breakLines, makeCues, retime, drawCaption, resting, isOff, marksOf } from './captions.js';
import { sync, voiceOf } from './sync.js';
import { planStory, planLocally, storyCues, stress, prepare, loadFaces, FACES, OFFLINE } from './story.js';
import { planCamera, zoomAt } from './camera.js';
import { library, loadFonts, importFonts, removeFont } from './fonts.js';
import { ring, settle as fitSounds, bellOf, aboutBell, hitOf, BELLS } from './bells.js';
import { sounds, soundOf, loadSounds, importSounds, removeSound, kit, kitOf, fetchKit } from './sounds.js';
import * as projects from './projects.js';
import { loadMatte, cutout, findHeads, headBetween, STEP } from './matte.js';
import * as T from './timeline.js';
import { makeGrade, gradePlan } from './grade.js';
import * as presets from './presets.js';
import { makePlayer } from './player.js';
import { makeFilm, bakeAll, shoot, pick as fetchFile, keep as saveToPhotos, share as passOn, give, pickSounds, copy as toClipboard, keepPictures } from './film.js';
import { native, named, Held, call, on as notice, haptic } from './lib/core.js';
import { KINDS, drawPicture } from './transitions.js';
import { makeStrip, peaksOf, PEAKS } from './strip.js';
import { renderEdit, pictureOf, verify } from './render.js';
import { pick } from './encoder.js';

const $ = s => document.querySelector(s);
const put = (el, key, value) => { if (el[key] !== value) el[key] = value; }; // writing what is there already makes the browser lay out the page again
const video = $('#video'), overlay = $('#overlay');
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or private mode: this session still works */ } };
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** What comes in place of something else slides up into it. */
const glide = el => calm.matches || el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.32,.72,0,1)' });

/** A look from before the lead words had a face of their own moves to the new pair of fonts; a font of the user stays. */
const renew = look => look && !look.leadFace && ['serif', 'script'].includes(look.face) ? { ...look, face: defaults().face } : look;
const style = { ...defaults(), ...renew(read('look')) };
if (!STYLES[style.style]) Object.assign(style, defaults());
const story = () => !!STYLES[style.style].story;
let file = null, info = null, words = [], cues = [], moves = [], keyed = []; // keyed: the zoom the keyframes ask for, see T.zooms()
/** How large the picture is at t: the moves of the camera and the keyframes of the user together. */
const viewAt = t => zoomAt(moves, t) * T.ramp(keyed, t);
let matte = null, heads = null; // the model that cuts out the speaker, and where their head is over time in this video
let job = null; // AbortController of the running recognition or export
let project = null; // the one being edited, saved after every change
let edit = null; // the timeline, see timeline.js
const files = new Map(), thumbs = new Map(); // of the pictures and sounds added on the timeline, by name; small pictures, the video itself under undefined
const fileOf = media => media ? bellOf(media)?.file || files.get(media) : file;
let past = [], future = [], present = null, touched = 0, travelling = false; // states to go back and forth to, as JSON; the state now; when it last changed
const snapshot = () => JSON.stringify({ words, look: style, edit });
/** Notes the words and the look for the undo button. Changes in quick succession, like dragging a slider, are one step. */
function note() {
  if (travelling || !edit || story() && words.length && !words[0].b) return; // screens not chosen yet
  const now = snapshot();
  if (now === present) return;
  if (present && Date.now() - touched > 500) past = [...past, present].slice(-50);
  present = now; touched = Date.now(); future = [];
}
function forget() { past = []; future = []; present = null; }
/** One step back, or forth again. */
function travel(back) {
  if (job) return;
  leave(); // what is still being typed is a change too
  const from = back ? past : future;
  if (!from.length) return;
  (back ? future : past).push(present);
  const { words: old, look, edit: cuts } = JSON.parse(from.pop());
  travelling = true; touched = 0;
  if (look.shape !== style.shape) heads = null;
  if (strip.pieces.length && JSON.stringify(cuts) !== JSON.stringify(edit)) strip.choose(null); // the numbers may stand for other pieces now
  words = old; edit = cuts; Object.assign(style, look);
  picked.clear(); cues = [];
  dial();
  fit();
  replay();
  rebuild();
  dialLoud();
  travelling = false; present = snapshot();
  keep();
  haptic();
}
$('#undo').onclick = () => travel(true);
$('#redo').onclick = () => travel(false);
function keep() {
  if (!project) return;
  note();
  if (native) layBehind();
  Object.assign(project, { words, edit, look: { ...style }, at: Date.now() });
  projects.save(project).then(markSaved, () => job || status('Không lưu được dự án trên máy này. Hãy xuất video trước khi thoát.', { error: true }));
}
let savedTimer = 0;
function markSaved() {
  $('#autosave').textContent = '✓ Đã lưu';
  $('#autosave').classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $('#autosave').classList.remove('on'), 1200);
}
/** The project on screen, so that it comes back by itself when the phone ended the app. */
const remember = () => write('open', project && { id: project.id, at: player.time });
// Going to another app is when iOS ends this one: everything is put away now.
document.addEventListener('visibilitychange', () => { if (document.hidden && project) { leave(); keep(); remember(); } });
/** The current picture with its caption, for the list of projects. */
async function snap(chosen) {
  const mine = project;
  if (native) keep(); // the picture takes a moment, the project may be closed by then
  const now = native && project ? await player.grab() : null;
  if (!project || project !== mine || !now && !player.picture) return;
  const { width, height } = crop() || info, c = document.createElement('canvas'), ctx = c.getContext('2d');
  c.width = 132; c.height = Math.round(132 * height / width);
  ctx.imageSmoothingQuality = 'high';
  if (now) ctx.drawImage(now, 0, 0, c.width, c.height); else onScreen(ctx, c.width, c.height);
  ctx.drawImage(overlay, 0, 0, c.width, c.height);
  if (!project.cover || chosen) project.thumb = c.toDataURL('image/jpeg', 0.8); // a cover the user chose stays
  c.width = 0;
  keep();
  strip.draw();
  return true;
}
/** The moment on show becomes the picture of the project. */
async function setCover() {
  player.pause();
  if (!await snap(true)) return advise('Chưa lấy được khung hình, thử lại nhé.');
  project.cover = true;
  keep();
  haptic('success');
  advise('Đã lấy khung hình này làm ảnh bìa.');
}

/* ---------- status line ---------- */
function status(text, { progress, action, onAction, error, ok, other } = {}) { // other: [label, do] for a second button
  $('#status').hidden = !text;
  $('#status').className = text && error ? 'error' : ok ? 'ok' : '';
  $('#status-text').textContent = text;
  $('#status-text').className = error ? 'error' : '';
  $('#bar').hidden = progress === undefined;
  if (progress === null) $('#bar').removeAttribute('value'); else $('#bar').value = progress || 0;
  $('#action').hidden = !action;
  $('#action').textContent = action || '';
  $('#action').onclick = onAction || null;
  $('#other').hidden = !other;
  $('#other').textContent = other?.[0] || '';
  $('#other').onclick = other?.[1] || null;
}
$('#hide-status').onclick = () => status('');

/* ---------- preview ---------- */
const SHAPES = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const crop = () => SHAPES[style.shape] && { width: SHAPES[style.shape][0], height: SHAPES[style.shape][1] };
/** The size of the finished video on the iPhone when its short side is `short`. The preview stays at 1080, for speed. */
function sized(short) {
  const { width, height } = crop() || info, k = short / Math.min(width, height), even = v => Math.round(v * k / 2) * 2;
  return { width: even(width), height: even(height) };
}
/** What the video itself brings to the shorter side of the frame. */
const brought = () => { const c = crop(); return c ? Math.min(info.width / c.width, info.height / c.height) * Math.min(c.width, c.height) : Math.min(info.width, info.height); };
/** The shorter side of the finished video: what was chosen for this project, else what the video brings. */
const shorter = () => project.res || (brought() > 1100 ? 2160 : 1080);
function dialSize() {
  if (!info || !project) return;
  put($('#res'), 'textContent', native && shorter() > 1080 ? '4K' : '1080P');
  $('#res').disabled = !native; // the browser writes 1080p
}
/** Asks for 1080p or 4K. */
$('#res').onclick = async () => {
  const sharp = brought() > 1100;
  const tell = (short, text) => { const { width, height } = sized(short); $(`#size [value="${short}"] small`).textContent = `${width}×${height}. ${text}`; };
  tell(2160, sharp ? 'Nét nhất. File lớn và xuất lâu hơn.' : 'Video gốc không tới 4K: chữ nét hơn, hình không nét thêm.');
  tell(1080, sharp ? 'Nhẹ và nhanh hơn, giảm nét so với video gốc.' : 'Hợp với video này. Nhẹ và nhanh hơn.');
  const short = await ask('#size');
  if (!short || !project) return;
  project.res = +short;
  dialSize(); keep(); haptic('select');
};
function fit() {
  if (!info) return;
  const { width, height } = crop() || info;
  const box = $('#stage').getBoundingClientRect(), k = Math.min(box.width / width, box.height / height);
  const w = Math.round(width * k), h = Math.round(height * k), dpr = Math.min(2, devicePixelRatio || 1); // a third pixel is not seen in moving letters but more than doubles the work
  $('#frame').style.cssText = `width:${w}px;height:${h}px`;
  zoomed = 0; // the line above took the zoom off
  pose();
  overlay.width = w * dpr; overlay.height = h * dpr; rested = null;
  draw();
  dialSize();
}
new ResizeObserver(fit).observe($('#stage'));
/** The video as it stands in the preview: cropped to the frame and zoomed. */
function onScreen(ctx, w, h) {
  const from = player.picture, { width, height } = crop() || info; // the canvas may have another shape: the picture is stretched to it
  if (!from) return;
  const wide = from.videoWidth || from.naturalWidth, high = from.videoHeight || from.naturalHeight;
  const fill = Math.max(width / wide, height / high) * viewAt(player.time), W = wide * fill * w / width, H = high * fill * h / height;
  ctx.drawImage(from, (w - W) / 2, (h - H) / 2, W, H);
}
let behind = [], baked = new Set(), baking = null, laid = '[]'; // captions the iPhone app draws itself, as they stand behind the speaker; those it has; the painting of them
/** Tells the iPhone app how the picture is framed and moves. */
function pose() { if (native && info) player.dress({ ...(crop() || outputSize(info.width, info.height, 1080)), moves, screens: behind }); }
/** Paints the captions that stand behind the speaker for the iPhone app, once the finger rests. */
function layBehind() {
  const list = cues.filter(c => c.head < 1 && !isOff(c)), size = info && (crop() || outputSize(info.width, info.height, 1080)), found = [], now = JSON.stringify(list.length ? [list.map(c => [c.start, c.end, c.head, c.at, c.starts, c.move, c.words]), style, size] : []);
  if (now === laid) return;
  laid = now;
  baking?.abort();
  const mine = baking = new AbortController();
  behind = []; baked = new Set(); pose();
  if (list.length) setTimeout(() => bakeAll(list, size, { ...style }, (screen, i) => { if (screen.behind) found.push([list[i], screen]); }, mine.signal).then(() => { if (!mine.signal.aborted) { behind = found.map(f => f[1]); baked = new Set(found.map(f => f[0])); pose(); } }).catch(() => {}), 500);
}
let shown = null, hits = [], zoomed = 0, rested = null; // rested: the caption that stands still on the canvas while playing, 'none' for none, null while something moves
let glided = -1e4, waiting = 0, mask = null, masked = 0; // when the strip last moved; the drawing that goes on with a caption; the person cut out, and when
$('#strip').addEventListener('scroll', () => { glided = performance.now(); });
function later() { rested = null; if (player.paused) waiting ||= requestAnimationFrame(() => { waiting = 0; glided = performance.now(); draw(); }); }
/** The person in the picture; while playing, ten times a second is enough. */
function person() {
  if (!player.picture) return null;
  if (player.paused || !mask || performance.now() - masked > 100) { masked = performance.now(); mask = cutout(matte, onScreen); }
  return mask;
}
const picked = new Set(); // words tapped on the video, waiting for a color
function draw() {
  if (!overlay.width || !edit) return; // no video open yet
  const t = player.time, ctx = overlay.getContext('2d');
  const zoom = viewAt(t), cue = cues.find(c => t >= c.start && t < c.end), chosen = chosenCues();
  if (zoom !== zoomed) $('#frame').style.setProperty('--zoom', zoomed = zoom);
  const rest = !player.paused && !picked.size && !carry && !chosen.length && resting(t, cue, style) ? cue ?? 'none' : null;
  if (!rest || rest !== rested) {
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    rested = rest;
    hits = drawCaption(ctx, overlay.width, overlay.height, t, cues, style, matte && person, performance.now() - glided < 200 && later);
    if (!carry && baked.has(cue)) ctx.clearRect(0, 0, overlay.width, overlay.height); // it is in the picture already
  }
  const next = !player.paused && story() && cues.find(c => c.start > t && !isOff(c));
  if (next) prepare(t, cue, ctx, overlay.width, overlay.height, next, style);
  const held = new Set(chosen.flatMap(c => c.words));
  for (const w of picked) if (!held.has(w) && !hits.some(h => h.word === w)) picked.delete(w);
  if (hits.length && held.has(hits[0].word)) { // the frame says: this can be dragged
    const b = around(hits), pad = overlay.width / 60;
    ctx.lineWidth = overlay.width / 240; ctx.strokeStyle = '#fff';
    ctx.strokeRect(b.left - pad, b.top - pad, b.right - b.left + 2 * pad, b.bottom - b.top + 2 * pad);
  }
  if (carry?.middle) { ctx.fillStyle = '#5aa2ff'; ctx.fillRect(overlay.width / 2 - 1, 0, 2, overlay.height); }
  ctx.lineWidth = overlay.width / 180; ctx.strokeStyle = '#5aa2ff';
  for (const h of hits) if (picked.has(h.word)) ctx.strokeRect(h.x, h.y, h.w, h.h);
  if (player.paused) grade?.outline(ctx);
  put($('#undo'), 'disabled', !past.length || !!job);
  put($('#redo'), 'disabled', !future.length || !!job);
  const key = T.keyAt(edit, t), pinned = String(!!key);
  if ($('#key-add').ariaPressed !== pinned) { $('#key-add').ariaPressed = pinned; $('#key-add').ariaLabel = key ? 'Bỏ khung hình chính' : 'Thêm khung hình chính'; }
  dialZoom();
  put($('#paint'), 'hidden', !picked.size);
  if (picked.size) {
  $('#stress').hidden = !story() || cues.filter(c => c.words.some(w => picked.has(w))).length > 1;
  $('[data-scope=key]').hidden = $('[data-scope=lead]').hidden = !story();
  $('#stress').textContent = [...picked].every(w => w.em) ? 'Thành từ dẫn' : 'Thành từ nhấn';
  $('#break').hidden = !story(); $('#break').disabled = !openers().length;
  $('#break').textContent = openers().length && openers().every(w => w.nl) ? 'Nối lại dòng' : 'Xuống dòng';
  const { font } = [...picked][0] || {};
  $('#word-face').value = FACES[font] ? font : '';
  put($('#word-sfx'), 'textContent', '♪ Tiếng: ' + nameOf(told()));
  $('#picked').textContent = cues.flatMap(c => c.words).filter(w => picked.has(w)).map(w => w.text).join(' ');
  }
  put($('#seek'), 'value', String(player.length ? +(t / player.length).toFixed(3) : 0));
  put($('#time'), 'textContent', clock(t) + (cutting() ? ',' + Math.floor(t * 10 % 10) : ''));
  strip.follow();
  const now = cues.findIndex(c => t >= c.start && t < c.end);
  if (now !== shown) { shown = now; document.querySelectorAll('.cue').forEach((e, i) => e.classList.toggle('on', i === now)); }
}
const player = (native ? makeFilm : makePlayer)(video, fileOf, {
  draw() { draw(); if (!player.paused && player.time >= until) { until = Infinity; player.pause(); } },
  play() { leave(); picked.clear(); $('#play').ariaLabel = 'Dừng'; },
  pause() { $('#play').ariaLabel = 'Phát'; draw(); if (project) remember(); const mine = project; setTimeout(() => project === mine && player.paused && snap(), 500); }, // the finger that stopped it may be about to scroll
  ready() { if (!project?.thumb) snap(); },
  error(media, e) {
    if (!project || $('#editor').hidden) return;
    if (e) status('Không phát được âm thanh: ' + e.message, { error: true });
    else if (media) status(`Không phát được ${project.media[media]?.name || 'hình ghép'}.`, { error: true });
    else status('Không phát được video này.', { error: true, action: 'Chọn lại', onAction: () => choose(project) });
  }
});
/** Hands the timeline to the player. */
function replay() {
  settle();
  player.load({ shots: T.shots(edit), sounds: T.sounds(edit), length: T.lanes(edit).length }, T.untouched(edit, info.duration));
  $('#total').textContent = clock(player.length);
  rekey();
  recolor();
}
/** The keyframes as they stand now, to the preview. */
function rekey() { keyed = T.zooms(edit); if (native) player.zooms(keyed); }
/** The kinds of files in the edit, for which tables of the Pro dials are made: 'plain', 'log' or 'hlg'. */
const kinds = () => { const of = f => f?.kind || (f?.log ? 'log' : 'plain'), all = new Set([of(info), ...Object.values(project?.media || {}).filter(m => !m.type?.startsWith('audio/')).map(of)]); if (!all.has('log') && T.grades(edit).some(g => g.color.log?.mode === 'on')) all.add('log'); return [...all]; };
/** What is filmed at t, for stateOf() in advice.js, or null where there is no picture. */
function filmedAt(t) {
  const list = T.shots(edit), s = list.find(s => t >= s.start && t < s.end) || list.findLast(s => !s.gap && Math.abs(s.end - t) < 0.1), of = s?.media ? project.media[s.media] : info;
  return !s || s.gap ? null : { kind: of?.kind || (of?.log ? 'log' : 'plain'), still: !!s.still, mixed: [info, ...Object.values(project.media || {})].some(f => f?.log) };
}
/** The picture on show with its colours, as large as a chat needs. */
async function showing() {
  if (!player.paused) { player.pause(); await new Promise(r => setTimeout(r, 400)); }
  return player.frame?.() ?? null;
}
/** Sends the colours to the iPhone app; the film stays as it is. */
function recolor(quick) { if (native) player.grade(gradePlan(edit, grade?.shown(), quick, kinds(), grade?.watching())); grade?.compare(); }
$('#play').onclick = () => { until = Infinity; player.paused ? player.play() : player.pause(); };
$('#seek').oninput = e => player.seek(e.target.value * player.length);

/* ---------- timeline ---------- */
let grade = null; // the panel of colours
const strip = makeStrip($('#strip'), player, {
  state: () => ({ edit, cues, length: player.length, cover: project?.thumb, files: media => ({ ...(media ? bellOf(media) || project.media[media] : { duration: info.duration, peaks: project.peaks }), thumbs: thumbs.get(media) }) }),
  change, addSound: () => shelve('music'), addCues: () => $('#make-cues').click(), cross: openCross,
  hideRow: lane => hideThem(lane === 'cues' ? [] : edit[lane].map((p, i) => ({ lane, i })), lane === 'cues' ? cues : []), crossed: () => $('#cross').hidden ? null : joint,
  climb(sel, t) {
    const speaks = sel.lane === 'main' && !edit.main[sel.i].media && !edit.voice, next = change(edit => T.climb(edit, sel, t));
    strip.choose(next ?? sel);
    if (!next) advise('Không đưa lên được: hàng chính cần còn ít nhất một đoạn, và đoạn đưa lên phải nằm trong lúc video đang chạy.');
    else if (speaks) advise('Giọng nói đã tách thành dải riêng và nút hút đã tắt, để lời vẫn khớp hình.');
  }, chosen: () => { settle(); picked.clear(); dialLoud(); tools(); draw(); if (strip.pieces.length || strip.cues.length) haptic('select'); },
  setCover,
  cue(i, again) {
    if (again) return type(i);
    const { cues: list } = strip, t = player.time;
    if (!list.includes(i) || strip.many && list.some(k => k !== i && t >= cues[k].start && t < cues[k].end)) return; // the strip stays under the finger while one of them can be seen
    show({ $cue: cues[i] });
  }
});
/** The button names the layout its next tap gives: as the app breaks it, one row, stacked, and back. */
const LAYOUTS = [{ name: 'Hai dòng' }, { name: 'Một dòng', single: true }, { name: 'Xếp dọc', upright: true }];
const nextLayout = () => { const all = mark => chosenCues().every(c => c.words[0][mark]); return !chosenCues().length ? 1 : all('upright') ? 0 : all('single') ? 2 : 1; };
const chosenCues = () => cutting() ? strip.cues.map(i => cues[i]).filter(Boolean) : [];
grade = makeGrade({
  edit: () => edit, time: () => player.time, sel: () => strip.sel, length: () => player.length, preview: recolor, redraw: draw, bare: on => on ? player.grade({ side: 2, cubes: {}, spans: [] }) : recolor(), taste: (x, y) => player.taste(x, y), follow: (...a) => player.follow(...a), still: () => player.still?.(), log: () => !!info?.log, give: f => native ? give(f) : share(f), scope: before => player.values ? player.values(before) : Promise.resolve(null), title: () => `Cap Nhanh ${file?.name?.replace(/\.[^.]+$/, '') || ''}`.trim(), ai: { source: filmedAt, frame: showing, copy: toClipboard, save: keepPictures, undo: () => $('#undo').click(), id: () => project?.id }, choose: s => strip.choose(s), fail: text => status(text, { error: true }),
  commit() { keep(); recolor(); $('#export').disabled = !ready() || !!job; strip.draw(); }
});
/* Presets: all adjustments of one video for the next ones. */
function listPresets(note = '') {
  const list = presets.all(), names = Object.keys(list);
  $('#preset-note').textContent = note || (names.length ? '' : 'Chưa có preset nào. Chỉnh xong một video thì bấm Lưu preset, lần sau chỉ cần bấm Áp dụng.');
  $('#preset-list').replaceChildren(...names.map(name => {
    const row = document.createElement('div'), label = Object.assign(document.createElement('span'), { textContent: name });
    const button = (text, className, fn) => Object.assign(document.createElement('button'), { textContent: text, className, ariaLabel: `${text} ${name}`, onclick: fn });
    row.append(label, button('Áp dụng', 'use', () => { $('#presets').close(); wearPreset(name); }),
      button('Xoá', '', () => { if (!confirm(`Xoá preset “${name}”?`)) return; const left = presets.all(); delete left[name]; presets.store(left); listPresets(); }));
    return row;
  }));
}
document.querySelectorAll('[data-presets]').forEach(b => { b.onclick = () => { player.pause(); listPresets(); $('#presets').showModal(); }; });
$('#presets-close').onclick = () => $('#presets').close();
$('#preset-keep').onclick = () => {
  const name = prompt('Đặt tên cho preset này')?.trim(), list = presets.all();
  if (!name || list[name] && !confirm(`Đã có preset “${name}”. Ghi đè?`)) return;
  try { presets.store({ ...list, [name]: presets.make(edit, style, media => BELLS[media] ? media : project.media[media]?.sound) }); listPresets(`Đã lưu “${name}”.`); } catch { listPresets('Không lưu được preset trên máy này.'); }
};
function wearPreset(name) {
  const preset = presets.all()[name], { look, music } = preset;
  leave();
  if (look.shape !== style.shape) heads = null;
  strip.choose(null); picked.clear();
  Object.assign(style, defaults(), renew(look));
  presets.wear(edit, preset);
  dial(); fit(); replay(); restyle(); dialLoud(); grade.show();
  const done = () => status(`Đã áp dụng preset “${name}”.`);
  if (!music || edit.music.length) { save(); return done(); }
  bring(async live => {
    await fetchKit(music.sound);
    live();
    const media = mediaFor(music.sound);
    if (!media) throw new Error('nhạc của preset không còn trong thư viện.');
    const long = BELLS[music.sound]?.long ?? project.media[media].duration, { rise, fall, vol } = music;
    change(edit => T.lay(edit, 'music', 0, { media, from: 0, to: Math.min(long, player.length), vol, ...(rise && { rise }), ...(fall && { fall }) }, player.length));
    done();
  }, 'Đã áp dụng preset nhưng không thêm được nhạc: ');
}
$('#copy').onclick = () => {
  const { sel } = strip;
  if (!sel) return;
  const next = change(edit => T.duplicate(edit, sel));
  if (next) strip.choose(next); else advise('Đoạn có giọng nói gốc không nhân bản được, để lời không bị đọc hai lần.');
};
let group = 'none', shownMode = 'none'; // the set of tools open while nothing is chosen
/** Shows what can be done with the things chosen. */
function tools() {
  const { pieces, cues: list, many } = strip, mode = pieces.length ? list.length ? 'mixed' : 'piece' : list.length ? 'cue' : group, name = (id, text) => put($(id + ' span'), 'textContent', text);
  document.querySelectorAll('#tools button').forEach(b => { put(b, 'hidden', !b.dataset.on.split(' ').includes(mode) || b.id === 'fade' && !(edit?.music.length && pieces.every(s => s.lane === 'music'))); });
  const chosen = chosenCues();
  $('#unpick').hidden = mode === 'none';
  if (mode !== shownMode) { shownMode = mode; $('#tools').scrollLeft = 0; glide($('#tools')); }
  document.querySelectorAll('[data-shape]').forEach(b => { b.ariaPressed = String(b.dataset.shape === style.shape); });
  if (chosen.length !== 1) $('#reword').hidden = true;
  $('#magnet').ariaPressed = String(!edit?.free);
  if (!chosen.some(c => c.words[0].dx || c.words[0].dy || c.words[0].zoom)) $('#home-cues').hidden = true;
  if (pieces.length > 1) $('#swap').hidden = $('#copy').hidden = true;
  if (pieces.length && pieces.every(s => s.lane === 'adjust')) for (const id of ['#detach', '#cross-tool', '#swap', '#loud']) $(id).hidden = true;
  grade?.show();
  if (!story()) $('#stack').hidden = true;
  if (!cues.length) for (const b of document.querySelectorAll('#tools [data-tab=text], #all-cues')) b.hidden = true;
  $('#many').ariaPressed = String(many);
  name('#many', many ? `Đã chọn ${pieces.length + list.length}` : 'Chọn nhiều');
  name('#stack', LAYOUTS[nextLayout()].name);
  name('#hide-cues', chosen.length && chosen.every(isOff) ? 'Hiện chữ' : 'Ẩn chữ');
  name('#hide', pieces.length && allOff(pieces, chosen) ? 'Hiện' : 'Ẩn');
}
document.querySelectorAll('[data-group]').forEach(b => { b.onclick = () => {
  haptic('select');
  if (b.dataset.group === 'edit') { // cutting is about one clip: the one under the white line is chosen
    const clip = T.clipAt(edit, player.time);
    return clip ? strip.choose({ lane: 'main', i: clip.i }) : advise('Đặt vạch trắng vào một đoạn hình rồi bấm lại.');
  }
  group = b.dataset.group; tools();
}; });
document.querySelectorAll('[data-shape]').forEach(b => { b.onclick = () => { style.shape = b.dataset.shape; heads = null; restyle(); fit(); seek(); tools(); haptic('select'); }; });
$('#many').onclick = () => {
  strip.many = !strip.many;
  if (strip.many) tools(); else strip.choose(null);
  if (strip.many) advise('Chạm vào từng mục để chọn thêm, chạm chỗ trống để bỏ chọn.');
};
$('#all-cues').onclick = () => { if (!cues.length) return advise('Chưa có caption nào.'); strip.many = true; strip.choose([...strip.pieces, ...cues.map((c, i) => ({ lane: 'cues', i }))]); };
$('#hide-cues').onclick = () => { const list = chosenCues(); mute(list, !list.every(isOff)); };
const allOff = (pieces, list) => pieces.every(s => edit[s.lane][s.i]?.off) && list.every(isOff);
/** Layers and captions off, or on again when all of them are off. */
function hideThem(pieces, list) {
  const off = !allOff(pieces, list);
  if (list.length) mute(list, off);
  if (pieces.length) change(edit => T.hide(edit, pieces, off));
  haptic('select'); strip.draw(); tools();
}
$('#hide').onclick = () => hideThem(strip.pieces, chosenCues());
$('#stack').onclick = () => { const { single, upright } = LAYOUTS[nextLayout()]; for (const w of chosenCues().flatMap(c => c.words)) Object.assign(w, { single, upright, nl: undefined }); save(); };
$('#home-cues').onclick = () => { for (const w of chosenCues().flatMap(c => c.words)) w.dx = w.dy = w.zoom = undefined; save(); };
$('#ink-cues').onclick = () => { player.pause(); aimInk('picked'); for (const w of chosenCues().flatMap(c => c.words)) picked.add(w); draw(); };
$('#ring-cues').onclick = () => attach([...new Set(chosenCues().flatMap(c => c.words))]);
$('#reword').onclick = () => type(strip.cues[0]);
let tip = '', passing = 0; // advice on the status line, gone with the next tap on the strip, or by itself
const advise = text => { status(tip = text); clearTimeout(passing); passing = setTimeout(settle, 5000); };
function settle() { if (tip && $('#status-text').textContent === tip) status(tip = ''); }
/** Changes the timeline and brings captions, preview and strip up to date. */
function change(fn) {
  leave();
  const out = fn(edit);
  keep();
  replay();
  rebuild();
  dialLoud();
  grade.show();
  return out;
}
$('#magnet').onclick = () => {
  const on = !!edit.free;
  if (on) strip.choose(null); // closing gaps gives the pieces other numbers
  change(edit => T.magnet(edit, on));
  advise(on ? 'Đã bật hút: các đoạn video tự khít vào nhau.' : 'Đã tắt hút: đoạn video kéo tới đâu nằm ở đó, xóa đoạn giữa thì để trống.');
};
const picking = () => strip.many || !!(picked.size || strip.pieces.length || strip.cues.length);
/** A tap where nothing is lets go of everything chosen. Not on document: Safari sends no such taps there. */
function release() { if (picking()) { strip.many = false; strip.choose(null); } }
$('#editor').onclick = e => { if (!e.target.closest('button, a, input, select, label, summary, dialog, .end, #overlay, #status, #paint, #volume, #fades, #cross, #grade, #zoom, #edit, #head, #controls, #dockbar, .tab')) release(); };
$('#unpick').onclick = () => { if (picking()) release(); else { group = 'none'; tools(); } haptic(); }; // one level up
const cutting = () => !$('#tab-cut').hidden;
$('#cut').onclick = () => {
  const at = player.time, next = change(edit => T.cut(edit, at, strip.sel));
  if (next) { haptic('heavy'); strip.choose(next); } else advise('Đặt vạch trắng vào giữa một đoạn rồi bấm Cắt.');
};
$('#drop').onclick = () => {
  leave();
  const { pieces } = strip, list = chosenCues(), gone = new Set(list.flatMap(c => c.words)), all = list.length === cues.length;
  strip.many = false;
  strip.choose(null);
  const done = change(edit => {
    if (all) for (const w of gone) w.off = true; // without any words the project would be recognized anew
    else if (gone.size) { words = words.filter(w => !gone.has(w)); words[0][starts()] = true; }
    return T.clear(edit, pieces);
  });
  haptic(done ? 'heavy' : 'error');
  if (!done) advise('Cần giữ lại ít nhất một đoạn hình.'); else if (all && gone.size) advise('Đã ẩn hết caption. Muốn hiện lại thì chọn caption rồi bấm Hiện chữ.');
};
$('#detach').onclick = () => {
  if (edit.voice) return advise('Giọng nói đã nằm trên dải riêng.');
  change(edit => T.detach(edit));
  advise('Đã tách tiếng thành dải riêng.');
};

/* Volumes: of the chosen piece, or of everything of that kind. */
const LOUD = { voice: () => [], music: () => edit.music, fx: () => edit.fx, extra: () => [...edit.over, ...edit.main].filter(p => p.media && !p.still) };
function louds(kind) {
  const all = LOUD[kind](), some = strip.pieces.map(s => edit[s.lane]?.[s.i]).filter(p => all.includes(p));
  return some.length ? some : all;
}
function dialLoud() {
  dialFades(); dialCross();
  if ($('#volume').hidden) return;
  for (const kind of Object.keys(LOUD)) {
    const input = $('#loud-' + kind), list = louds(kind), off = edit.mute && (kind === 'extra' || kind === 'voice' && !edit.voice), v = off ? undefined : kind === 'voice' ? edit.loud : list[0]?.vol;
    input.disabled = v === undefined;
    input.value = Math.round((v ?? 0) * 100);
    input.nextElementSibling.textContent = off ? 'tắt' : v === undefined ? '–' : input.value + '%';
  }
}
for (const kind of Object.keys(LOUD)) {
  $('#loud-' + kind).oninput = e => { e.target.nextElementSibling.textContent = e.target.value + '%'; };
  $('#loud-' + kind).onchange = e => change(edit => { if (kind === 'voice') edit.loud = e.target.value / 100; else for (const p of louds(kind)) p.vol = e.target.value / 100; });
}
$('#loud').onclick = $('#volume-done').onclick = () => {
  const on = $('#volume').hidden;
  $('#volume').hidden = !on; $('#tools').hidden = on;
  dialLoud();
};

/* Keyframes of the zoom: at the moment under the line. */
/** Draws anew after a keyframe changed; the film stays as it is. */
function pinned() { rekey(); stand(); keep(); $('#export').disabled = !ready() || !!job; strip.draw(); draw(); }
function openZoom(on) {
  if (on) { grade.close(); closeCross(); $('#volume').hidden = $('#fades').hidden = true; }
  $('#zoom').hidden = !on; $('#tools').hidden = on;
  dialZoom();
}
function dialZoom() {
  if ($('#zoom').hidden) return;
  const input = $('#zoom-size'), clip = T.clipAt(edit, player.time), value = clip ? Math.round(T.zoomOf(edit.main[clip.i], clip.t) * 100) : 100;
  put(input, 'disabled', !clip);
  put($('#zoom-drop'), 'disabled', !T.keyAt(edit, player.time));
  put(input, 'value', String(value));
  put(input.nextElementSibling, 'textContent', value + '%');
}
$('#key-add').onclick = () => {
  leave(); player.pause();
  if (T.keyAt(edit, player.time)) { T.dropKey(edit, player.time); pinned(); return haptic(); }
  const clip = T.clipAt(edit, player.time);
  if (!clip) return advise('Đặt vạch trắng vào một đoạn hình rồi bấm lại.');
  T.setKey(edit, player.time, T.zoomOf(edit.main[clip.i], clip.t));
  haptic('heavy');
  openZoom(true);
  pinned();
};
$('#zoom-size').oninput = e => { player.pause(); T.setKey(edit, player.time, e.target.value / 100); rekey(); draw(); };
$('#zoom-size').onchange = pinned;
$('#zoom-drop').onclick = () => { if (T.dropKey(edit, player.time)) { pinned(); haptic(); } };
$('#zoom-done').onclick = () => openZoom(false);

/* Moving about: from one cut or keyframe to the next, and the preview over the whole screen. */
const stops = () => [...T.edges(edit), ...T.keyTimes(edit), player.length].sort((a, b) => a - b);
$('#prev').onclick = () => { leave(); until = Infinity; player.seek(stops().findLast(t => t < player.time - 0.05) ?? 0); haptic('select'); };
$('#next').onclick = () => { leave(); until = Infinity; player.seek(stops().find(t => t > player.time + 0.05) ?? player.length); haptic('select'); };
/** What TikTok lays over a video, drawn over the full screen, so that words and faces can be kept clear of it. */
const zones = () => { $('#safe').hidden = !$('#editor').classList.contains('full') || $('#zones').ariaPressed !== 'true'; };
$('#full').onclick = () => { const on = $('#editor').classList.toggle('full'); $('#full').ariaPressed = String(on); zones(); };
$('#zones').onclick = () => { $('#zones').ariaPressed = String($('#zones').ariaPressed !== 'true'); haptic('select'); zones(); };
$('#help').onclick = () => { player.pause(); ask('#guide'); };

/* Transitions: where two clips of the main track meet. */
let joint = null, until = Infinity; // the piece whose beginning is being changed; where a preview of it stops
let sides = [], playing = 0; // the pictures on either side of it; the next picture of the samples
$('#cross-kinds').append(...[['', { name: 'Không' }], ...Object.entries(KINDS)].map(([kind, { name, secs }]) => {
  const b = document.createElement('button'), box = document.createElement(kind ? 'canvas' : 'span');
  b.dataset.kind = kind;
  if (kind) { box.width = 84; box.height = 112; } else box.textContent = '⊘';
  b.append(box, name);
  b.onclick = () => { if (kind && kind !== edit.main[joint].enter?.kind) $('#cross-secs').value = secs; setCross([joint], kind); };
  return b;
}));
/** Plays every transition on its button, slower than it is, while the video rests. */
function sample(now) {
  if ($('#cross').hidden) return;
  playing = requestAnimationFrame(sample);
  if (!player.paused) return;
  const x = now / 1000 % 1.8 / 0.9 - 0.3;
  for (const c of document.querySelectorAll('#cross-kinds canvas')) {
    const p = sides[x < 0.5 ? 0 : 1], { kind } = c.parentElement.dataset, w = p.naturalWidth || p.width;
    if (w) drawPicture(c.getContext('2d'), p, w, p.naturalHeight || p.height, 1, x > 0 && x < 1 ? { kind, x, secs: KINDS[kind].secs } : null);
  }
}
/** Shows the choices for the cut before piece i. */
function openCross(i) {
  grade.close();
  joint = i;
  $('#volume').hidden = $('#fades').hidden = $('#zoom').hidden = $('#tools').hidden = true; $('#cross').hidden = false;
  strip.choose(null);
  player.seek(T.lanes(edit).main[i].at);
  sides = [[edit.main[i - 1], true], [edit.main[i], false]].map(([p, last]) => {
    const list = thumbs.get(p.media) || [], t = last ? p.to : p.from, near = list.length && list.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
    if (near) return Object.assign(new Image(), { src: near.url });
    const c = Object.assign(document.createElement('canvas'), { width: 66, height: 88 }), ctx = c.getContext('2d');
    ctx.fillStyle = last ? '#4a5a63' : '#b98a2e'; ctx.fillRect(0, 0, 66, 88);
    return c;
  });
  cancelAnimationFrame(playing); playing = requestAnimationFrame(sample);
  dialCross();
  $('#cross-kinds [aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'center' });
}
function closeCross() { if ($('#cross').hidden) return; $('#cross').hidden = true; $('#tools').hidden = false; strip.draw(); }
function dialCross() {
  if ($('#cross').hidden) return;
  if (!T.cuts(edit).includes(joint)) return closeCross(); // the clips were changed meanwhile
  const { kind = '', secs, quiet } = edit.main[joint].enter || {}, input = $('#cross-secs');
  if (kind) $('#cross-sound').checked = !quiet;
  if (secs) input.value = secs;
  input.nextElementSibling.textContent = seconds(+input.value);
  document.querySelectorAll('#cross-kinds button').forEach(b => { b.ariaPressed = String(b.dataset.kind === kind); });
  $('#cross-all').hidden = T.cuts(edit).length < 2;
}
/** Sets a transition and plays it once. */
function setCross(list, kind) {
  player.pause();
  haptic();
  change(edit => T.cross(edit, list, kind, +$('#cross-secs').value, !$('#cross-sound').checked));
  if (!kind) return;
  const { at } = T.lanes(edit).main[joint], half = $('#cross-secs').value / 2;
  player.seek(at - half - 0.5);
  player.play();
  until = at + half + 0.5;
}
$('#cross-secs').oninput = e => { e.target.nextElementSibling.textContent = seconds(+e.target.value); };
$('#cross-secs').onchange = $('#cross-sound').onchange = () => { const { kind } = edit.main[joint].enter || {}; if (kind) setCross([joint], kind); };
$('#cross-all').onclick = () => {
  const list = T.cuts(edit), { kind } = edit.main[joint].enter || {};
  setCross(list, kind);
  advise(kind ? `Đã đặt ${KINDS[kind].name} cho ${list.length} chỗ nối.` : 'Đã bỏ hết chuyển cảnh.');
};
$('#cross-done').onclick = closeCross;
$('#cross-tool').onclick = () => {
  const list = T.cuts(edit), { sel } = strip, { main } = T.lanes(edit), mine = sel?.lane === 'main' && [sel.i, sel.i + 1].find(i => list.includes(i));
  if (!list.length) return advise('Chuyển cảnh cần hai đoạn nằm sát nhau: bấm Cắt để chia video, hoặc thêm một video, ảnh vào giữa.');
  openCross(mine || list.reduce((a, b) => Math.abs(main[b].at - player.time) < Math.abs(main[a].at - player.time) ? b : a));
};

/* How music swells, dies away and blends into the next: of the chosen pieces, else of the whole: the first, the last, and every place where two meet. */
const SLOPES = {
  rise: () => tunes() ?? edit.music.slice(0, 1).map(() => 0),
  fall: () => tunes() ?? edit.music.slice(-1).map(() => edit.music.length - 1),
  blend: () => { const some = tunes(); return T.joints(edit).filter(i => !some || some.includes(i) || some.includes(i - 1)); }
};
function tunes() { const some = strip.pieces.filter(s => s.lane === 'music').map(s => s.i); return some.length ? some : null; }
const seconds = v => String(v).replace('.', ',') + ' s';
function dialFades() {
  if ($('#fades').hidden) return;
  for (const kind of Object.keys(SLOPES)) {
    const input = $('#fade-' + kind), list = SLOPES[kind]();
    input.disabled = !list.length;
    input.value = edit.music[list[0]]?.[kind] || 0;
    input.nextElementSibling.textContent = list.length ? seconds(+input.value) : '–';
  }
  const meet = SLOPES.blend();
  $('#fade-note').textContent = !meet.length ? 'Crossfade cần hai đoạn nhạc nằm sát nhau trên timeline.' : meet.every(i => T.seam(edit, i)) ? 'Hai đoạn này là một bài cắt đôi nên crossfade nghe vẫn liền. Muốn mix: xóa một đoạn rồi thêm bài khác vào chỗ đó.' : 'Crossfade: bài trước nhỏ dần trong lúc bài sau lớn dần.';
}
for (const kind of Object.keys(SLOPES)) {
  $('#fade-' + kind).oninput = e => { e.target.nextElementSibling.textContent = seconds(+e.target.value); };
  $('#fade-' + kind).onchange = e => change(edit => {
    const v = +e.target.value;
    for (const i of SLOPES[kind]()) if (kind === 'blend') T.blend(edit, i, v, media => project.media[media].duration); else if (v) edit.music[i][kind] = v; else delete edit.music[i][kind];
  });
}
$('#fade').onclick = $('#fades-done').onclick = () => {
  const on = $('#fades').hidden;
  $('#fades').hidden = !on; $('#tools').hidden = on;
  dialFades();
  const box = $('#strip .lanes'), row = $('.piece.music');
  if (box) box.scrollTop = on && row ? row.offsetTop + row.offsetHeight + 6 - box.clientHeight : 0; // the panel leaves little room: the music has to be seen
};

/** Keeps a file with the project under a new name. Nothing waits for the phone to store it. */
function adopt(f, about) {
  const media = 'm' + (1 + Math.max(0, ...Object.keys(project.media).map(k => +k.slice(1)))), { id } = project;
  files.set(media, f);
  project.media[media] = { name: f.name, type: f.type, ...about };
  projects.saveMedia(id, media, f).catch(() => status('Máy không đủ chỗ để giữ file này cho lần sau. Hãy xuất video trước khi thoát.', { error: true }));
  return media;
}
/** Runs the adding of a file: one at a time, for the project that was open when it began. */
async function bring(work, failed) {
  const mine = project;
  status('Đang thêm…', { progress: null });
  try { await work(() => { if (project !== mine) throw new DOMException('', 'AbortError'); }); } catch (e) { if (project === mine && e.name !== 'AbortError') status(failed + e.message, { error: true }); }
}
/** A photo upright and no larger than a video needs. */
async function photo(f) {
  const img = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
  c.width = 0;
  return new File([blob], f.name, { type: 'image/jpeg' });
}
/** Asks in one of the sheets; the value of the button tapped, '' when it was closed. */
const ask = id => new Promise(answer => {
  const sheet = $(id);
  sheet.returnValue = '';
  sheet.onclose = () => answer(sheet.returnValue);
  if (!sheet.open) sheet.showModal(); // two quick taps ask once
});
document.querySelectorAll('#where button, #keep button, #size button, #guide button, #speech > button').forEach(b => { b.onclick = () => b.closest('dialog').close(b.value); });
let instead = null; // the piece the next picture takes the place of
const pickPicture = sel => { instead = sel; player.pause(); if (native) fetchFile('any').then(f => f && addPicture(f), e => status('Không lấy được file: ' + e.message, { error: true })); else $('#picture-file').click(); };
$('#add-picture').onclick = $('#plus').onclick = () => pickPicture(null);
$('#swap').onclick = () => {
  const { sel } = strip;
  if (!['main', 'over'].includes(sel?.lane)) return advise('Chạm vào một đoạn video hoặc ảnh để chọn, rồi bấm Thay thế.');
  pickPicture({ ...sel });
};
$('#picture-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) addPicture(f); };
function addPicture(f) {
  const at = player.time, sel = instead;
  bring(async live => {
    const still = f.type.startsWith('image/'), ready = still && !(f instanceof Held) ? await photo(f) : f, about = still ? {} : await probe(f);
    if (about.audioOnly) throw new Error('file này chỉ có tiếng.');
    live();
    status('');
    const old = sel && edit[sel.lane][sel.i];
    if (sel && !old) return;
    const spoken = old && !old.media && !edit.voice && words.some(w => w.start < old.to && w.end > old.from);
    const answer = !sel ? await ask('#where') : spoken ? await ask('#keep') : 'no';
    if (!answer) return;
    live();
    const media = adopt(ready, { duration: about.duration, silent: still });
    live();
    const piece = { media, from: 0, to: still ? 3 : about.duration, vol: answer === 'main' ? 1 : 0, ...(still && { still }) };
    strip.choose(change(edit => {
      if (sel) { T.swap(edit, sel, still ? { ...piece, to: Infinity } : piece, answer === 'yes'); return sel; }
      return answer === 'main' ? T.insert(edit, at, piece) : T.lay(edit, 'over', Math.min(at, player.length - 0.5), piece);
    }));
    supply();
  }, sel ? 'Không thay được: ' : 'Không thêm được hình: ');
}

/* ---------- library of sounds ---------- */
let kind = 'music'; // the group on show
let goal = null; // what the chosen sound is for: words, 'sfxKey' or 'sfxLead' of the look, or null to lay it at the moment on show
const trial = new Audio(); // plays a sound of the library
function hush() { trial.pause(); URL.revokeObjectURL(trial.src); trial.removeAttribute('src'); document.querySelectorAll('#shelf .hear').forEach(b => { b.textContent = '▶'; }); }
trial.onended = () => { if (!trial.src.startsWith('data:')) hush(); };
function shelve(which, to = null) {
  player.pause();
  goal = to;
  kind = which;
  $('#sound-note').textContent = '';
  listSounds();
  if (!$('#sounds').open) $('#sounds').showModal();
  $('#shelf .now')?.scrollIntoView({ block: 'center' });
}
const MINE = 'Của bạn', BASE = 'Cơ bản';
$('#shelf-group').append(new Option('Tất cả hiệu ứng', ''), ...[MINE, BASE, ...new Set(kit.map(k => k.group))].map(g => new Option(g, g)));
$('#shelf-group').onchange = () => { listSounds(); $('#shelf').scrollTop = 0; };
const HUSH = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgLsAAAB3AQACABAAZGF0YQIAAAAAAA==';
/** Plays a sound of the library. Safari lets the player start only during a tap: it starts silent then, and may go on once the file has come. */
async function hearIt({ id, blob }, live) {
  if (!blob) {
    trial.src = HUSH; trial.play().catch(() => {});
    await fetchKit(id);
    if (!live()) return;
    ({ blob } = soundOf(id));
  }
  trial.src = URL.createObjectURL(blob);
  await trial.play();
}
function listSounds() {
  hush();
  document.querySelectorAll('#kinds button').forEach(b => { b.ariaPressed = String(b.dataset.kind === kind); });
  const only = kind === 'fx' && $('#shelf-group').value, list = kind === 'fx' ? [...sounds(kind).map(s => ({ ...s, group: MINE })),
    ...Object.keys(BELLS).map(id => ({ id, name: BELLS[id].name, duration: BELLS[id].long, blob: bellOf(id).file, ours: true, group: BASE })), ...kit.map(k => ({ ...k, ours: true }))].filter(s => !only || s.group === only) : sounds(kind);
  $('#shelf-group').hidden = kind !== 'fx';
  const now = Array.isArray(goal) ? told(goal) : goal && style[goal];
  if (goal) list.unshift({ id: 'auto', name: Array.isArray(goal) ? 'Tự động' : goal === 'sfxKey' ? 'AI chọn theo nghĩa câu' : 'Tự đổi luân phiên' }, ...(goal === 'sfxKey' ? [{ id: 'turns', name: 'Tự đổi luân phiên' }] : []), { id: 'none', name: 'Không có tiếng' });
  $('#kinds').hidden = !!goal;
  $('#sounds-title').textContent = !goal ? 'Thư viện âm thanh' : goal === 'sfxKey' ? 'Tiếng cho chữ nhấn' : goal === 'sfxLead' ? 'Tiếng cho chữ dẫn' : 'Tiếng cho “' + goal.map(w => w.text).join(' ') + '”';
  $('#sounds-empty').hidden = !!list.length;
  let before;
  $('#shelf').replaceChildren(...list.flatMap(sound => {
    const { id, name, duration, ours, group } = sound, silent = ['auto', 'turns', 'none'].includes(id), head = !only && group && group !== before ? [Object.assign(document.createElement('h3'), { textContent: before = group })] : [];
    const row = document.createElement('div'), text = document.createElement('span'), make = (className, textContent, ariaLabel, onclick) => Object.assign(document.createElement('button'), { className, textContent, ariaLabel, onclick });
    const title = name.replace(/\.\w+$/, ''), hear = make('hear', '▶', 'Nghe thử ' + title, () => {
      const on = hear.textContent === '▶';
      hush();
      if (!on) return;
      hear.textContent = '❚❚';
      hearIt(sound, () => hear.isConnected && hear.textContent !== '▶').catch(e => { if (e.name !== 'AbortError') { hush(); $('#sound-note').textContent = 'Không nghe thử được: ' + e.message; } });
    });
    text.append(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('small'), { textContent: silent ? '' : duration < 10 ? duration.toFixed(1).replace('.', ',') + ' giây' : clock(duration) }));
    if (goal && now === id) row.className = 'now';
    row.append(...(silent ? [] : [hear]), text, make('use', goal && now === id ? 'Đang dùng' : 'Dùng', 'Dùng ' + title, () => { $('#sounds').close(); if (goal) assign(id); else use(id); }));
    if (!silent && !ours) row.append(make('', 'Xóa', 'Xóa ' + title, async () => {
      if (!confirm(`Xóa ${title} khỏi thư viện? Dự án đã dùng âm thanh này vẫn giữ nguyên.`)) return;
      try { await removeSound(id); listSounds(); } catch (e) { $('#sound-note').textContent = 'Không xóa được: ' + e.message; }
    }));
    return [...head, row];
  }));
}
/** The file of a sound of the library in this project; the same one many times is one file. */
function mediaFor(id) {
  if (BELLS[id]) return id;
  const s = soundOf(id);
  return Object.keys(project.media).find(m => project.media[m].sound === id && files.has(m)) || s && adopt(new File([s.blob], s.name, { type: s.type }), { duration: s.duration, peaks: s.peaks, sound: id });
}
const coming = new Set(), missing = new Set();
/** Fetches a sound the captions ask for that this project does not have yet, as when a new video is given the look of the last one. */
function send(id) {
  if (coming.has(id) || missing.has(id)) return;
  const mine = project;
  coming.add(id);
  fetchKit(id).catch(e => { missing.add(id); if (project === mine) status('Thiếu một tiếng của caption: ' + e.message, { error: true }); }).then(() => {
    coming.delete(id);
    if (project && !coming.size) { touched = Date.now(); rebuild(); } // `touched`: not a step to undo
  });
}
/** How a sound falls on a word, for ring(). */
function about(id) {
  const media = mediaFor(id), { hit, vol } = kitOf(id) || {};
  if (!media && kitOf(id)) send(id);
  if (!media || BELLS[id]) return media && aboutBell(id);
  const { duration, peaks } = project.media[media];
  return { media, hit: hit ?? hitOf(peaks, PEAKS), long: duration, vol: vol ?? 0.6 };
}
/** The sound all these words were given, 'auto' for none; undefined when they differ. */
function told(list = [...picked]) { const all = new Set(list.map(w => w.sfx || 'auto')); return all.size === 1 ? [...all][0] : undefined; }
const nameOf = id => id === undefined ? 'nhiều loại' : id === 'auto' ? 'tự động' : id === 'none' ? 'không có' : id === 'turns' ? 'Tự đổi' : BELLS[id]?.name || kitOf(id)?.name || (soundOf(id)?.name || Object.values(project?.media || {}).find(m => m.sound === id)?.name || 'đã xóa').replace(/\.\w+$/, '');
/** Opens the library to give words a sound. */
function attach(list) { if (list.length) shelve('fx', list); }
$('#word-sfx').onclick = () => attach(cues.flatMap(c => c.words).filter(w => picked.has(w)));
const DIALS = { sfxKey: '#sfx-key', sfxLead: '#sfx-lead' };
for (const to of Object.keys(DIALS)) $(DIALS[to]).onclick = () => shelve('fx', to);
async function assign(id) {
  const mine = project, to = goal;
  try { await fetchKit(id); } catch (e) { if (project === mine) status('Chưa gắn được tiếng: ' + e.message, { error: true }); return; }
  if (project !== mine) return;
  if (Array.isArray(to)) for (const w of to) w.sfx = id === 'auto' ? undefined : id; else {
    if (to === 'sfxKey' && id === 'auto') { // chosen again: read again
      if (style[to] === id) { thought.clear(); for (const w of words) w.read = w.fit = undefined; }
      asked.delete(project);
    }
    style[to] = id; restyle(); dialSfx();
  }
  save(); draw();
  if (Array.isArray(to) && id !== 'auto' && id !== 'none') advise('Đã gắn tiếng, tự khớp lúc chữ hiện. Chạm chữ khác để gắn tiếp.');
}
function dialSfx() {
  for (const to of Object.keys(DIALS)) { $(DIALS[to]).textContent = style[to] === 'auto' ? to === 'sfxKey' ? 'AI chọn' : 'Tự đổi' : nameOf(style[to]); $(DIALS[to]).parentElement.hidden = !style.sfx || !story(); }
}
/** Puts a sound of the library on its track: the first music from the beginning, anything else at the moment on show. */
function use(id) {
  const { kind: lane, duration } = soundOf(id) || kitOf(id) || { kind: 'fx', duration: BELLS[id].long }, now = lane === 'fx' || edit.music.length ? player.time : 0;
  bring(async live => {
    await fetchKit(id);
    live();
    const media = mediaFor(id), near = cues.flatMap(c => isOff(c) ? [] : c.at || c.starts || [c.start]).reduce((a, t) => Math.abs(t - now) < Math.abs(a - now) ? t : a, Infinity);
    const at = lane === 'fx' ? Math.max(0, (Math.abs(near - now) < 0.4 ? near : now) - about(id).hit) : now; // an effect falls on the word showing about now
    if (at > player.length - 0.2) throw new Error('hết chỗ ở cuối video, hãy kéo vạch trắng về trước.');
    live();
    strip.choose(change(edit => T.lay(edit, lane, at, { media, from: 0, to: Math.min(duration, player.length - at), vol: lane === 'fx' ? kitOf(id)?.vol ?? 1 : 0.3 }, player.length)));
    if ($('#status-text').className !== 'error') status('');
  }, 'Không thêm được âm thanh: ');
}
$('#add-music').onclick = () => shelve('music');
$('#add-fx').onclick = () => shelve('fx');
document.querySelectorAll('#kinds button').forEach(b => { b.onclick = () => shelve(b.dataset.kind); });
$('#sounds').onclose = hush;
/** Adds what `choose` gives to the group on show. In the iPhone app the files are chosen there and never pass through the page. */
async function addSounds(choose) {
  const to = kind, busy = on => { $('#add-sound').disabled = on; $('#add-sound').textContent = on ? 'Đang thêm…' : 'Thêm từ máy'; };
  let note = '';
  busy(true); $('#sound-note').textContent = '';
  try { note = await importSounds(await choose(), to); } catch (e) { note = 'Không thêm được: ' + e.message; }
  busy(false);
  listSounds();
  $('#sound-note').textContent = note;
}
$('#add-sound').onclick = () => native ? addSounds(pickSounds) : $('#sound-file').click();
$('#sound-file').onchange = e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) addSounds(async () => files);
};
loadSounds().catch(() => {}); // storage blocked: the library starts empty

let supplying = false;
/** Fetches the small pictures and the waves the strip still lacks, while nothing else is going on. */
async function supply() {
  if (supplying || job || !cutting() || !project) return;
  supplying = true;
  const mine = project;
  try {
    const used = [undefined, ...new Set([...edit.main, ...edit.over].map(p => p.media).filter(Boolean))];
    for (const media of used) {
      if (project !== mine || job) break;
      if (!thumbs.has(media)) {
        const found = project.media[media]?.silent ? [{ t: 0, url: await small(fileOf(media)) }] : await thumbsOf(fileOf(media)).catch(() => []);
        if (project !== mine) break;
        thumbs.set(media, found);
        strip.draw();
      }
    }
    if (project === mine && !job && !project.peaks) {
      const samples = await extractAudio(file).catch(() => null);
      if (project === mine && samples) { project.peaks = peaksOf(samples, RATE); keep(); strip.draw(); }
    }
  } finally { supplying = false; if (project && project !== mine) supply(); }
}
async function small(f) {
  const img = await createImageBitmap(f instanceof Held ? await f.blob() : f), c = Object.assign(document.createElement('canvas'), { width: 66, height: 88 }), k = Math.max(66 / img.width, 88 / img.height);
  c.getContext('2d').drawImage(img, 33 - img.width * k / 2, 44 - img.height * k / 2, img.width * k, img.height * k);
  img.close();
  return c.toDataURL('image/jpeg', 0.7);
}

/* ---------- tap a word, then give it a color or a font ---------- */
const around = list => ({ left: Math.min(...list.map(h => h.x)), right: Math.max(...list.map(h => h.x + h.w)), top: Math.min(...list.map(h => h.y)), bottom: Math.max(...list.map(h => h.y + h.h)) });
/** Where a finger is on the canvas; k: canvas pixels per pixel of the page. */
function spot(e) { const box = overlay.getBoundingClientRect(), k = overlay.width / box.width; return { k, x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k }; }
const nowCue = () => cues.findIndex(c => player.time >= c.start && player.time < c.end);

/** The caption on show and the other chosen ones, which change together; null when there is none on show. */
function hand() {
  leave(); player.pause();
  const i = nowCue(), me = { lane: 'cues', i };
  if (!hits.length || i < 0) return null;
  if (cutting() && !strip.cues.includes(i)) strip.choose(strip.many ? [...strip.cues.map(i => ({ lane: 'cues', i })), ...strip.pieces, me] : me);
  return [...new Set([cues[i], ...chosenCues()])];
}
/* Two fingers anywhere on the preview change the size of the caption. */
const fingers = new Map();
let pinch = null;
const apart = () => { const [a, b] = [...fingers.values()]; return Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)); };
$('#stage').addEventListener('pointerdown', e => {
  if (!fingers.size) carried = false;
  if (e.pointerType === 'mouse' || fingers.size > 1) return;
  fingers.set(e.pointerId, e);
  if (fingers.size < 2) return;
  carry = null;
  const list = hand();
  if (!list) return;
  pinch = { from: apart(), list: list.map((c, n) => ({ c, size: n ? c.words[0].zoom || 1 : c.size })) };
  for (const { c, size } of pinch.list) c.held = size;
}, true); // before the caption can be picked up by the second finger
$('#stage').addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, e);
  if (!pinch) return;
  for (const { c, size } of pinch.list) for (const w of c.words) w.zoom = Math.max(0.3, Math.min(4, size * apart() / pinch.from));
  draw();
});
for (const type of ['pointerup', 'pointercancel']) $('#stage').addEventListener(type, e => {
  if (!fingers.delete(e.pointerId) || !pinch) return;
  const { list } = pinch, size = list[0].c.size; // as far as the frame let it grow
  pinch = null; carried = true;
  list.forEach(({ c }, n) => { delete c.held; for (const w of c.words) w.zoom = +(n ? w.zoom || 1 : size).toFixed(3); });
  touched = 0; keep(); tools(); draw();
});

/* Dragging the caption on the video. The other chosen captions move along. */
let carry = null, carried = false; // carried: the click that ends a drag is no tap
overlay.onpointerdown = e => {
  if (carry || pinch || fingers.size > 1 || e.button) return;
  carried = typing !== null;
  if (carried) return typed(); // this tap only puts the keyboard away
  const p = spot(e), b = hits.length && around(hits), slack = 24 * p.k;
  if (b && p.x > b.left - slack && p.x < b.right + slack && p.y > b.top - slack && p.y < b.bottom + slack) { carry = { ...p, id: e.pointerId }; overlay.setPointerCapture(e.pointerId); }
};
overlay.onpointermove = e => {
  if (e.pointerId !== carry?.id) return;
  const p = spot(e), W = overlay.width, H = overlay.height, hold = (d, a, b) => Math.max(a, Math.min(b, d));
  let x = p.x - carry.x, y = p.y - carry.y;
  if (!carry.list) {
    if (Math.hypot(x, y) < 6 * p.k) return;
    const list = hand();
    if (!list) return void (carry = null);
    const box = around(hits), usual = list[0].by; // where it stands now, which the edge of the frame may have limited
    carry.box = box; carry.dx = usual.x / W;
    carry.list = list.map((c, n) => ({ words: c.words, dx: n ? c.words[0].dx || 0 : usual.x / W, dy: n ? c.words[0].dy || 0 : usual.y / H }));
  }
  x = hold(x, Math.min(0, -carry.box.left), Math.max(0, W - carry.box.right)); y = hold(y, Math.min(0, -carry.box.top), Math.max(0, H - carry.box.bottom));
  carry.middle = Math.abs(carry.dx * W + x) < 7 * p.k;
  if (carry.middle) x = -carry.dx * W;
  for (const { words: ws, dx, dy } of carry.list) for (const w of ws) { w.dx = +(dx + x / W).toFixed(4) || undefined; w.dy = +(dy + y / H).toFixed(4) || undefined; }
  draw();
};
overlay.onpointerup = overlay.onpointercancel = e => {
  if (e.pointerId !== carry?.id) return;
  carried = !!carry.list; carry = null;
  if (carried) { touched = 0; keep(); tools(); draw(); } // every drag is a step of its own to undo
};
overlay.onclick = e => {
  if (carried) return void (carried = false);
  leave();
  const { x, y, k } = spot(e), slack = 10 * k;
  player.pause();
  const near = hits.filter(h => x > h.x - slack && x < h.x + h.w + slack && y > h.y - slack && y < h.y + h.h + slack);
  const off = h => Math.hypot(Math.max(h.x - x, 0, x - h.x - h.w), Math.max(h.y - y, 0, y - h.y - h.h)) + Math.abs(y - h.y - h.h / 2) / 1e3;
  const hit = near.sort((a, b) => off(a) - off(b))[0];
  aimInk('picked');
  if (cutting()) { // the first tap chooses the caption, the next one a word of it
    const i = nowCue();
    if (!hit) return release();
    if (!strip.cues.includes(i)) return strip.tap({ lane: 'cues', i });
  }
  if (!hit) picked.clear(); else if (!picked.delete(hit.word)) picked.add(hit.word);
  draw();
};
let scope = 'picked'; // what a color goes to: the picked words, or in the whole video the key words, the lead words or all
function aimInk(to) {
  scope = to;
  document.querySelectorAll('#scope button').forEach(b => { b.ariaPressed = String(b.dataset.scope === to); });
}
document.querySelectorAll('#scope button').forEach(b => { b.onclick = () => aimInk(b.dataset.scope); });
function ink(color) {
  if (scope !== 'picked') return tint(scope, color);
  for (const w of picked) w.color = color;
  keep();
  draw();
}
/** Colors the whole video; words that had a color of their own follow. Without a color: back to white, key words like the rest. */
function tint(to, color) {
  for (const w of words) if (to === 'all' || !!w.em === (to === 'key')) w.color = undefined;
  if (to === 'key') style.key = color || '';
  else {
    style.key = to === 'all' ? '' : style.key || style.lead; // the key words keep the color they had
    style.lead = color || '#ffffff';
  }
  $('#lead').value = style.lead;
  restyle();
}
function dress(list, font) {
  for (const w of list) w.font = font;
  keep();
  draw();
}
/** The first picked word of every caption, where a new row can start: not in front of its first word. */
const openers = () => cues.map(c => c.words.find(w => picked.has(w))).filter((w, i) => w && w !== cues[i].words[0]);
$('#break').onclick = () => {
  const list = openers(), nl = !list.every(w => w.nl) || undefined;
  for (const w of list) { Object.assign(w, { nl }); for (const x of cues.find(c => c.words.includes(w)).words) x.single = x.upright = undefined; }
  save();
};
$('#stress').onclick = () => {
  stress(cues.find(c => c.words.some(w => picked.has(w))).words, picked);
  save();
};
$('#word-face').onchange = e => dress(picked, e.target.value || undefined);
$('#swatches').prepend(...Object.entries({ Cam: '#ff5a1f', Vàng: '#ffd400', 'Xanh chanh': '#d2ff3a', 'Xanh dương': '#4db8ff', Hồng: '#ff6fae' }).map(([name, color]) => {
  const b = Object.assign(document.createElement('button'), { className: 'ink', ariaLabel: name, onclick: () => ink(color) });
  b.style.background = color;
  return b;
}));
$('#ink').oninput = e => ink(e.target.value);
$('#plain').onclick = () => ink(undefined);
$('#done').onclick = () => { picked.clear(); draw(); };

/* ---------- captions ---------- */
const thought = new Map(); // the captions of a video, as sent: what the AI chose for them
const asked = new WeakSet(); // projects whose captions the AI was given: once by itself, more only when the user says so, to spare the free quota
let thinking = false;
/** Has the AI read the captions once and choose sounds that fit what is said. Until it answers, and without it, ring() goes by single words. */
function think(again) {
  if (!style.sfx || style.sfxKey !== 'auto' || !cues.length || words.some(w => w.read)) return;
  const lines = cues.map((c, i) => `${i + 1}. ${c.words.map(w => w.text).join(' ')}`), all = lines.join('\n');
  const mine = project, sent = cues, parts = [''], put = (cues, picks) => { fitSounds(cues, picks); for (const c of cues) for (const w of c.words) w.read = true; };
  if (thought.has(all)) return put(cues, thought.get(all)); // as after an undo
  if (thinking || asked.has(mine) && !again) return;
  asked.add(mine); thinking = true;
  for (const l of lines) if (parts.at(-1).length + l.length < 3800) parts[parts.length - 1] += l + '\n'; else parts.push(l + '\n');
  const ask = async part => {
    for (const way of waysOf('/api/sound', score)) try { return (await way(part, AbortSignal.timeout(45000))).picks.slice(); } catch { /* the next one */ }
    throw new Error('no answer');
  };
  if (!job) status('AI đang đọc lời để chọn tiếng hợp nghĩa…', { progress: null });
  Promise.all(parts.map(ask)).then(found => {
    const picks = found.flat();
    thinking = false;
    if (!picks.length) throw new Error('nothing chosen');
    thought.set(all, picks);
    if (project !== mine) { if (project) rebuild(); return; } // the next video had to wait
    put(sent, picks); // also when the captions were cut anew meanwhile: the words are the same
    touched = Date.now(); // not a step to undo
    rebuild(); keep();
    const n = edit.fx.filter(p => p.auto !== undefined).length;
    if (!job) advise(`AI đã chọn tiếng theo nghĩa từng câu, tổng cộng ${n} tiếng. Chạm chữ nào để đổi tiếng của chữ đó.`);
  }).catch(() => { thinking = false; if (project !== mine) { if (project) rebuild(); } else if (!job) status('Chưa dùng được AI, đang chọn tiếng theo từ khóa.', { action: 'Thử lại', onAction: () => think(true) }); });
}
/** Keeps the sounds of the captions with their words, see T.chime. */
function chime() {
  think();
  const plan = ring(cues, style, about);
  if (coming.size || !T.chime(edit, plan)) return; // with a file still on its way the plan is not whole
  if (strip.pieces.some(s => s.lane === 'fx')) strip.choose(null); // the numbers may stand for other sounds now
  keep();
  replay();
}
function rebuild() {
  const unplanned = story() && words.length && !words[0].b;
  if (unplanned && !job) return arrange();
  const make = story() ? storyCues : makeCues;
  cues = unplanned || !words.length ? [] : T.untouched(edit, info.duration) ? make(words) : T.cuesOn(words, edit, make);
  if (!unplanned && project) chime();
  aim();
  $('#mark-hint').hidden = !story() || !cues.length;
  $('#export').disabled = !ready() || !!job;
  shown = rested = null;
  // Lines are updated in place: replacing the one being typed in would close the keyboard.
  const list = $('#cues');
  while (list.children.length > cues.length) list.lastChild.remove();
  while (list.children.length < cues.length) list.append(line());
  cues.forEach((cue, i) => {
    const row = list.children[i], [go, input, ok, off] = row.children;
    row.$cue = cue; // $: Safari 27 has a `cue` of its own on every element, and drops what is written to it
    const text = lineOf(cue.words);
    if (row.$text !== text) input.value = row.$text = text; // a caption that did not change keeps what is being typed
    ok.hidden = input.value === text;
    put(go, 'textContent', clock(cue.start));
    go.ariaLabel = 'Tới ' + clock(cue.start);
    input.ariaLabel = 'Lời lúc ' + clock(cue.start);
    row.classList.toggle('off', isOff(cue));
    put(off, 'textContent', isOff(cue) ? 'Bật' : 'Tắt');
    off.ariaLabel = off.textContent + ' caption lúc ' + clock(cue.start);
  });
  $('#mute').hidden = !cues.length;
  const lines = cues.map(c => clock(c.start) + ' ' + c.words.map(w => w.text).join(' ')), all = lines.join('\n');
  if (list.$all !== all) for (const id of ['#from', '#to']) {
    const at = Math.max(0, Math.min($(id).selectedIndex, cues.length - 1));
    $(id).replaceChildren(...lines.map((text, i) => new Option(text, i)));
    $(id).selectedIndex = at;
  }
  list.$all = all;
  strip.draw();
  tools();
  draw();
  seek();
  supply();
}
/** Something to export: any video, once the screens of its captions are chosen. */
const ready = () => cues.length || !words.length || !story() || !!words[0].b;

const field = row => row.children[1];
/** Puts an edited line on the video. Leaving a field does it too, but a phone can hide the keyboard without leaving. */
function apply(row) {
  if (field(row).value === row.$text) return;
  if (!reword(row, field(row).value).length) row.remove(); // an emptied line deletes its words
  save();
}
/** Applies every line still waiting and closes the keyboard: before playing, tapping the video, exporting and leaving. */
function leave() {
  if (typing !== null) typed();
  for (const row of [...$('#cues').children]) apply(row);
  if (document.activeElement?.closest('.cue')) document.activeElement.blur();
}
/* One line per caption. Return splits it at the cursor, backspace at its start joins it to the line above. */
const starts = () => story() ? 'b' : 'br'; // the mark on the first word of a caption
function lineOf(ws) {
  const stars = (w, by) => story() && w.em && !by?.em ? '*' : '';
  return ws.map((w, i) => stars(w, ws[i - 1]) + w.text + stars(w, ws[i + 1])).join(' ');
}
function line() {
  const row = document.createElement('div'), go = document.createElement('button'), input = document.createElement('input');
  row.className = 'cue';
  const ok = Object.assign(document.createElement('button'), { className: 'apply primary', textContent: 'Áp dụng', hidden: true });
  ok.onmousedown = e => e.preventDefault(); // the field keeps the focus, so the keyboard stays
  ok.onclick = () => { apply(row); if (row.isConnected) show(row); };
  input.oninput = () => { ok.hidden = input.value === row.$text; };
  go.onclick = input.onfocus = () => show(row);
  input.onblur = () => apply(row); // not onchange: iOS leaves that one out when the keyboard is closed (WebKit bug 307150)
  input.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); split(row, input); }
    if (e.key === 'Backspace' && !input.selectionEnd && row.previousSibling) { e.preventDefault(); join(row, input); }
  };
  const off = document.createElement('button');
  off.onclick = () => mute([row.$cue], !isOff(row.$cue));
  row.append(go, input, ok, off);
  return row;
}
/** Hides captions in the video, or shows them again; their words stay in the list. */
function mute(list, off) {
  for (const w of list.flatMap(c => c.words)) w.off = off;
  save();
}
$('#from').onchange = () => { $('#to').selectedIndex = Math.max($('#to').selectedIndex, $('#from').selectedIndex); };
for (const [id, off] of [['#mute-on', true], ['#mute-off', false]]) $(id).onclick = () => {
  const [a, b] = [$('#from').selectedIndex, $('#to').selectedIndex].sort((x, y) => x - y);
  mute(cues.slice(a, b + 1), off);
};
/** Goes to a moment when all words of the line are on screen. */
function show({ $cue: cue }) {
  player.pause();
  player.seek(Math.max(cue.start + 0.01, Math.min((cue.starts || cue.words.map(w => w.start)).at(-1) + 0.35, cue.end - 0.2)));
}
function save() { keep(); rebuild(); }
/** Puts words a..b back on the voice, from what was first heard in this video. */
function align(a, b) {
  if (project.heard) sync(words.slice(a, b), project.heard, project.voice, words[a - 1]?.end ?? 0, words[b]?.start ?? info.duration);
}
function reword(row, text) {
  const old = row.$cue.words, ws = retime(old, text, story());
  const k = words.indexOf(old[0]), a = Math.max(0, k - 12), b = k + ws.length + 12;
  const between = words.splice(k, words.indexOf(old.at(-1)) - k + 1, ...ws).filter(w => !old.includes(w)); // cut out of the video, but there when the cut is pulled open
  align(a, b); // with the lines around it: a word can move from one line to the next
  if (!T.untouched(edit, info.duration)) for (const w of ws) T.hearable(w, edit);
  for (const w of between) words.splice(words.findLastIndex((x, i) => i < k + ws.length && x.start <= w.start) + 1, 0, w);
  row.$text = field(row).value; // taken over: leaving the field must not apply it again
  return ws;
}

/* Typing the words of a caption chosen on the timeline: the field stands above the video, where no keyboard covers it. */
let typing = null; // which caption
const typedRow = () => $('#cues').children[typing];
function type(i) {
  player.pause();
  typing = i;
  if ($('#edit').hidden) { $('#edit').hidden = false; $('#editor').classList.add('typing'); }
  $('#edit-text').value = typedRow().$text;
  $('#edit-prev').disabled = !i; $('#edit-next').disabled = i === cues.length - 1;
  show(typedRow());
  $('#edit-text').focus();
  room();
}
/** Puts what was typed on the video. */
function take() {
  const row = typedRow(), i = typing;
  typing = null; // saving must not come back here
  if (row) { field(row).value = $('#edit-text').value; apply(row); }
  typing = i;
}
function typed() {
  take();
  typing = null;
  $('#edit').hidden = true; $('#editor').classList.remove('typing');
  $('#edit-text').blur();
  room();
}
function step(by) {
  const i = typing, before = cues.length;
  take();
  const next = Math.min(cues.length - 1, cues.length < before && by > 0 ? i : i + by); // an emptied caption is gone
  if (next < 0) return typed();
  strip.choose({ lane: 'cues', i: next });
  type(next);
}
/** Fits the page above the keyboard, which Safari lays over it, and above the bars of browsers whose 100dvh reaches behind them. */
function room() {
  const box = $('#editor');
  box.style.height = typing === null ? '' : visualViewport.height + 'px';
  if (typing === null && visualViewport.scale === 1) {
    const over = box.offsetHeight - innerHeight;
    if (over > 0 && over < 160) box.style.height = innerHeight + 'px'; // more than that is a keyboard
  }
  if (typing !== null) scrollTo(0, 0);
}
visualViewport.addEventListener('resize', room);
addEventListener('resize', room);
$('#edit-text').onblur = () => typing === null || typed();
$('#edit-text').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); typed(); } };
for (const [id, go] of [['#edit-prev', () => step(-1)], ['#edit-next', () => step(1)], ['#edit-done', typed]]) {
  $(id).onmousedown = e => e.preventDefault(); // the field keeps the focus, so the keyboard stays
  $(id).onclick = () => typing === null || go();
}
function split(row, input) {
  const count = text => (story() ? text.replaceAll('*', '') : text).split(/\s+/).filter(Boolean).length;
  let left = input.value.slice(0, input.selectionStart), right = input.value.slice(input.selectionStart);
  if (!count(left)) return;
  if (!count(right)) return row.nextSibling && field(row.nextSibling).focus();
  if (story() && left.split('*').length % 2 === 0) { left += '*'; right = '*' + right; } // cut inside an emphasis: both halves keep it
  reword(row, left + ' ' + right)[count(left)][starts()] = true;
  const next = line();
  row.after(next);
  save();
  field(next).focus();
  field(next).setSelectionRange(0, 0);
}
function join(row, input) {
  const above = row.previousSibling, first = above.$cue.words, ws = reword(row, input.value);
  if (ws.length) for (let i = words.indexOf(first.at(-1)) + 1; i <= words.indexOf(ws[0]); i++) words[i][starts()] = false; // and on words cut out in between
  for (const w of ws) Object.assign(w, marksOf(first[0]));
  if (story() && first.some(w => w.em) && !(first.at(-1).em && ws[0]?.em)) ws.forEach(w => { w.em = false; }); // one emphasis per caption
  field(above).focus(); // before the line goes, so the keyboard stays
  row.remove();
  save();
  const at = above.$text.split(' ').slice(0, first.length).join(' ').length + (ws.length ? 1 : 0);
  field(above).setSelectionRange(at, at);
  show(above);
}

/** Plans the zooms, and with them where the head is. */
function aim() {
  moves = style.autoZoom ? planCamera(cues.filter(c => !isOff(c))) : [];
  stand();
  if (native) layBehind();
}
/** Tells every caption how high the head is while it shows; without that it stays in front. */
function stand() {
  const tops = style.behind && heads && (T.untouched(edit, info.duration) ? heads : T.headsOn(heads, edit, STEP));
  for (const c of cues) c.head = tops ? headBetween(tops, c.start, c.end, viewAt) : undefined;
}
/** Looks for the speaker once per video and shape, when captions should stand behind them. */
async function seek() {
  if (!style.behind || heads || job || !cues.length) return;
  const mine = job = new AbortController(), live = () => job === mine;
  const say = p => live() && status('Đang tách nền…', { progress: p, action: 'Hủy', onAction: () => mine.abort() });
  $('#export').disabled = $('#again').disabled = true;
  say(null);
  try {
    const model = await loadMatte(), found = await findHeads(file, info.duration, crop(), say, mine.signal);
    if (!live()) return;
    matte = model; heads = found;
    status(heads.some(h => h < 1) ? '' : 'Không thấy người trong video, chữ vẫn nằm phía trước.');
  } catch (e) {
    if (!live()) return;
    style.behind = $('#behind').checked = false;
    status(mine.signal.aborted ? '' : 'Không tách được nền: ' + e.message, { error: true });
  } finally {
    if (live()) { job = null; $('#again').disabled = false; restyle(); rebuild(); }
  }
}

/** Story style only: lets the language model choose the screens and the emphasis for words that have none yet. */
/** The ways to have an AI do a task, the preferred one first: each takes (text, signal). `write` is the task for Gemini, `path` the same online. */
function waysOf(path, write) {
  const online = async (text, signal) => {
    const res = await fetch(path, { method: 'POST', body: text, signal });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const gemini = (text, signal) => write((system, input) => writeWithGemini(key(), system, input, signal), text);
  if ($('#engine').value === 'phone') return [text => write((system, input) => call('think', { data: system, text: input }), text)];
  return !key() ? [online] : $('#engine').value === 'gemini' ? [gemini, online] : [online, gemini];
}
/** Why the AI of the iPhone gave no answer, when that is known. */
const excuse = async () => $('#engine').value === 'phone' ? (await call('wits').catch(() => null))?.mind : '';
async function arrange() {
  const mine = job = new AbortController(), live = () => job === mine, list = words;
  cues = [];
  $('#export').disabled = $('#again').disabled = true;
  status('Đang chọn chữ nhấn và bố cục…', { progress: null, action: 'Hủy', onAction: () => mine.abort() });
  let smart = false;
  try { smart = await planStory(list, mine.signal, waysOf('/api/direct', direct)); } catch { planLocally(list); }
  if (!live()) return;
  job = null;
  $('#again').disabled = false;
  list.forEach(w => { w.planned = true; });
  keep();
  if (smart) status(''); else status(await excuse() || OFFLINE, { action: 'Thử lại', onAction: () => { list[0].b = false; rebuild(); } });
  rebuild();
}

/* ---------- open + recognize ---------- */
let opening = null, wanted = null; // the latest request to open; the project whose video is being chosen again
async function open(f, saved, replace) {
  const mine = opening = {};
  $('#home-error').textContent = '';
  let next, extra;
  try {
    next = await probe(f);
    if (next.audioOnly) throw new Error('file này chỉ có tiếng, hãy chọn video.');
    saved ??= await projects.find(projects.idOf(f)).catch(() => null);
    extra = await gather(saved, next.duration);
  } catch (e) { if (mine === opening) $('#home-error').textContent = 'Không mở được video: ' + e.message; return; }
  if (mine !== opening) return;
  job?.abort(); job = null;
  file = f; info = next; heads = null; cues = []; moves = []; keyed = []; forget();
  group = 'none';
  project = { id: projects.idOf(f), name: f.name, media: {}, ...saved, size: f.size, duration: info.duration };
  player.reset(); files.clear(); thumbs.clear();
  edit = extra?.edit || T.fresh(info.duration);
  for (const [media, blob] of extra?.found || []) files.set(media, blob);
  words = project.words || [];
  if (!words.some(w => w.planned)) words.forEach(w => { w.b = false; }); // planned by older rules: keep the words, plan again
  if (STYLES[project.look?.style]) Object.assign(style, defaults(), renew(project.look)); else Object.assign(style, { style: 'story', glow: 0 }); // older projects keep a look that can no longer be chosen
  $('#home').hidden = true; $('#editor').hidden = false; room();
  write('open', { id: project.id, at: 0 });
  status(extra?.lost ? 'Thiếu file ghép thêm, các đoạn đó đã được bỏ khỏi timeline.' : '', { error: true });
  replay();
  strip.many = false; strip.choose(null);
  dial();
  fit();
  if (words.length && !project.heard) listen(true); // a project from before the recognition was kept
  rebuild();
  if (saved) note(); else keep(); // the state to undo back to; a new video is in the library at once
  projects.saveVideo(project.id, f, replace).catch(() => job || !$('#status').hidden || status('Máy không đủ chỗ để lưu video này. Lời vẫn được lưu, khi mở lại dự án cần chọn lại video.', { error: true }));
}
/** Every panel and the full screen closed, so that the next project starts with its timeline. */
function closePanels() {
  grade.close();
  $('#editor').classList.remove('full'); $('#full').ariaPressed = 'false'; zones();
  $('#zoom').hidden = $('#volume').hidden = $('#fades').hidden = $('#cross').hidden = true;
  $('#tools').hidden = false;
  for (const tab of ['cut', 'style', 'text']) $('#tab-' + tab).hidden = tab !== 'cut';
  group = 'none';
}
/** The timeline of a saved project with its files. Pieces whose file is gone are left out. */
async function gather(saved, duration) {
  if (!saved?.edit) return null;
  const edit = { fx: [], adjust: [], ...structuredClone(saved.edit) }, found = new Map(); // from before there were effects
  if (edit.main.some(p => !p.media && !p.gap && p.to > duration + 0.1)) return null; // another video was chosen in its place
  const used = new Set([...edit.main, ...edit.over, ...edit.music, ...edit.fx].map(p => p.media).filter(m => m && !bellOf(m)));
  for (const media of used) {
    const blob = await projects.mediaOf(saved.id, media).catch(() => null), { name, type } = saved.media?.[media] || {};
    if (blob) found.set(media, named(blob, name || media, blob.type || type));
  }
  projects.tidyMedia(saved.id, used).catch(() => {});
  for (const lane of ['main', 'over', 'music', 'fx']) edit[lane] = edit[lane].filter(p => !p.media || bellOf(p.media) || found.has(p.media));
  for (const p of edit.main) if (p.enter && !KINDS[p.enter.kind]) delete p.enter; // a transition the app no longer has
  return { edit: edit.main.some(p => !p.gap) ? edit : T.fresh(duration), found, lost: found.size < used.size };
}
/** The user's own Gemini key, kept on this device only. */
function key() { return read('geminiKey') || ''; }
function askKey(then) {
  const found = prompt((key() ? 'Dán khóa Gemini mới. Khóa cùng dự án Google thì vẫn chung lượt.' : 'Dán khóa Gemini vào đây.') + ' Lấy khóa miễn phí tại aistudio.google.com/apikey')?.trim();
  if (!found) return;
  keepKey($('#key').value = found);
  then?.();
}

/** The sound of the video. When Safari cannot read the chosen file any more, the copy this app keeps takes its place. */
async function hear(onProgress) {
  try { return await extractAudio(file, onProgress); } catch (e) {
    if (!lost(e)) throw e;
    const id = project.id, copy = await projects.videoOf(project).catch(() => null);
    if (!copy || project?.id !== id) throw e;
    const again = named(copy, file.name, copy.type), samples = await extractAudio(again, onProgress);
    if (project?.id === id) { file = again; player.reset(); replay(); }
    return samples;
  }
}
/** Safari could not read the file: "The I/O read operation failed." */
const lost = e => e.name === 'NotReadableError' || /I\/O read/i.test(e.message);
const LOST = 'iPhone không đọc được file video này nữa. Hãy chọn lại video, lời đã sửa vẫn còn.';

/** Brings the recognizer into the iPhone, then goes on with the video. */
async function fetchEar() {
  const mine = project, tell = p => project === mine && status(`Đang tải bộ nhận dạng ${Math.round(p * 100)}%, giữ app mở`, { progress: p, action: 'Hủy', onAction: () => call('unfetch') });
  tell(0); notice('fetching', tell);
  const failed = await call('fetch').then(() => null, e => e);
  notice('fetching', () => {});
  if (project !== mine) return;
  if (failed) status(failed.message, { error: true, action: 'Tải về', onAction: fetchEar, other: ['Dùng mạng lần này', () => listen(false, true)] }); else listen();
}

/** Recognizes the video. `again`: a project from before the first recognition was kept; its words stay, only their times are set anew. */
async function listen(again, online) {
  const mine = job = new AbortController(), live = () => job === mine;
  const say = (text, progress) => live() && status(again ? 'Đang khớp lại chữ theo giọng nói…' : text, { progress, action: 'Hủy', onAction: () => mine.abort() });
  $('#export').disabled = $('#again').disabled = true;
  try {
    say('Đang tách âm thanh…', 0);
    const samples = await hear(p => say('Đang tách âm thanh…', p));
    mine.signal.throwIfAborted();
    say('Đang nhận dạng lời nói…', null);
    const here = $('#engine').value === 'phone' && !online;
    if (here && !(await call('wits')).ear) throw Object.assign(new Error('Cần tải bộ nhận dạng lời nói vào iPhone: 574 MB, chỉ một lần. Nên dùng Wi-Fi.'), { ear: true });
    const lang = $('#lang').value, gemini = () => hearWithGemini(samples, lang, key(), p => say('Gemini đang nghe lời nói…', p), mine.signal);
    const found = $('#engine').value === 'gemini' ? await gemini()
      : await transcribe(samples, lang, p => say('Đang nhận dạng lời nói…', p), mine.signal, here).catch(e => { if (e.spent && key()) return gemini(); throw e; });
    if (!live()) return;
    if (!found.length) throw new Error('Không nghe thấy lời nói trong video.');
    project.heard = found.map(({ text, start, end }) => ({ text, start, end }));
    project.voice = voiceOf(samples, RATE);
    project.peaks = peaksOf(samples, RATE);
    if (words.length) forget(); // the old words or their old times: nothing to go back to
    if (again) for (let k = 0; k < words.length; k += 300) align(k, k + 300); // in parts: the work grows with the square of the length
    else words = breakLines(found, style.perCue);
    asked.delete(project); // new words to read
    keep();
    status('');
  } catch (e) {
    if (!live()) return;
    const canceled = mine.signal.aborted;
    if (again) status(''); // the project works as before; the next time it is opened tries again
    else if (lost(e)) status(LOST, { error: true, action: 'Chọn lại', onAction: () => choose(project) });
    else if (e.ear) status(e.message, { action: 'Tải về', onAction: fetchEar, other: ['Dùng mạng lần này', () => listen(false, true)] });
    else if (e.busy) status(e.message, { error: true, action: 'Đổi khóa', onAction: () => askKey(listen), other: ['Thử lại', () => listen()] });
    else if (e.spent || e.key) status(e.message, { error: true, action: 'Nhập khóa', onAction: () => askKey(listen) });
    else status(canceled ? 'Đã hủy nhận dạng.' : e.message, { error: !canceled, action: 'Thử lại', onAction: () => listen() });
    mine.abort(); // stop the chunks still on their way
  } finally {
    if (live()) { job = null; $('#again').disabled = false; rebuild(); }
  }
}
function choose(p, from = 'video') {
  if (!native) { wanted = p; return $('#file').click(); }
  $('#home-error').textContent = '';
  fetchFile(from).then(f => f && open(f, p, !!p), e => { $('#home-error').textContent = 'Không lấy được video: ' + e.message; });
}
$('#pick').onclick = () => choose(null);
$('#pick-file').onclick = () => choose(null, 'file');
$('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) open(f, wanted, !!wanted); };
$('#back').onclick = () => {
  leave();
  const running = job;
  job = null; running?.abort();
  $('#again').disabled = false;
  player.pause();
  picked.clear(); draw(); snap();
  closePanels();
  project = null;
  write('open', null);
  $('#editor').hidden = true; $('#home').hidden = false;
  glide($('#home'));
  listProjects();
};
/** Asks for the language and the model, then makes the captions. */
$('#make-cues').onclick = $('#again').onclick = async () => {
  if (job) return;
  leave(); player.pause();
  $('#speech-go').textContent = words.length ? 'Nhận dạng lại' : 'Tạo phụ đề';
  const mine = project;
  if (await ask('#speech') !== 'go' || project !== mine || job) return;
  if (!words.length || confirm('Nhận dạng lại sẽ thay toàn bộ lời đã sửa. Tiếp tục?')) listen();
};

/* ---------- past projects ---------- */
const when = d => `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
async function listProjects() {
  const found = await projects.list().catch(() => []); // storage blocked: nothing to show
  $('#none').hidden = !!found.length;
  $('#count').textContent = found.length ? `${found.length} dự án` : '';
  const today = new Date().setHours(0, 0, 0, 0), age = at => at >= today ? 'Hôm nay' : at >= today - 6 * 864e5 ? '7 ngày qua' : 'Trước đó';
  let group = '';
  $('#projects').replaceChildren(...found.flatMap(({ project: p, video: here }) => {
    const make = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
    const row = make('div'), go = make('button'), shot = make('span'), text = make('span'), title = make('b', projects.titleOf(p)), drop = make('button', '✕');
    const pic = make(p.thumb ? 'img' : 'i');
    if (p.thumb) { pic.src = p.thumb; pic.alt = ''; }
    const about = make('small', here ? [p.at && when(new Date(p.at)), `${Math.max(1, Math.round(p.size / 1e6))} MB`].filter(Boolean).join(' · ') : 'Cần chọn lại video');
    shot.className = 'shot'; shot.append(pic, make('small', clock(p.duration)));
    text.append(title, about);
    go.className = 'open'; go.append(shot, text);
    go.onclick = async () => {
      if (!here) return choose(p);
      const blob = await projects.videoOf(p).catch(() => null);
      if (blob) open(named(blob, p.name, blob.type), p);
      else $('#home-error').textContent = 'Không đọc được video đã lưu của dự án này.';
    };
    drop.ariaLabel = 'Xóa dự án ' + title.textContent;
    drop.onclick = async () => {
      if (!confirm('Xóa dự án này khỏi app? Video gốc trong máy không bị ảnh hưởng.')) return;
      try { await projects.remove(p); } catch (e) { $('#home-error').textContent = 'Không xóa được dự án: ' + e.message; }
      listProjects();
    };
    row.append(go, drop);
    const head = age(p.at || 0);
    if (head === group) return [row];
    group = head;
    return [make('h3', head), row];
  }));
}
projects.adoptOld().catch(() => {}).then(listProjects).then(comeBack);
/** The app was ended while a project was open: it opens again where it was. Only once, should opening it be what ends the app. */
async function comeBack() {
  const last = read('open');
  write('open', null);
  if (!last || project) return;
  const found = (await projects.list().catch(() => [])).find(x => x.project.id === last.id && x.video), blob = found && await projects.videoOf(found.project).catch(() => null);
  if (!blob) return;
  await open(named(blob, found.project.name, blob.type), found.project);
  if (project?.id === last.id && last.at) setTimeout(() => project?.id === last.id && player.seek(last.at), 600);
}

$('#lang').value = read('lang') || 'vi';
$('#lang').onchange = e => write('lang', e.target.value);
if (native) { $('#engine').prepend(new Option('Trong iPhone (không cần mạng)', 'phone')); $('#promise').textContent = 'Video luôn nằm trên máy.'; }
else $('#pick b').textContent = 'Nhập video'; // the browser's own chooser offers Photos and Files
$('#engine').value = read('engine') || (native ? 'phone' : 'cloud');
if (!$('#engine').value) $('#engine').value = 'cloud'; // a model that is no longer offered
const showKey = () => { $('#gemini').hidden = $('#engine').value !== 'gemini' && !key(); $('#saved').hidden = !key(); }; // a saved key can be changed whatever model is picked
$('#engine').onchange = e => { write('engine', e.target.value); showKey(); };
showKey();
$('#key').value = key();
function keepKey(value) { write('geminiKey', value); $('#saved').hidden = !key(); }
$('#key').oninput = e => keepKey(e.target.value.trim()); // not onchange: iOS leaves that one out when the keyboard is closed
$('#change-key').onclick = () => askKey();
globalThis.caches?.delete('autosub-models').catch(() => {}); // models this app once kept on the phone, up to 190 MB
try { localStorage.removeItem('pass'); } catch { /* storage blocked: nothing was saved */ } // left by the version with OpenAI

/* ---------- export ---------- */
let lock = null; // a phone that dims or sleeps stops the video decoder
async function awake(on) {
  try {
    if (on) lock = await navigator.wakeLock.request('screen');
    else { await lock?.release(); lock = null; }
  } catch { /* not supported or refused: the export still runs */ }
}
$('#export').onclick = async () => {
  if (job) return;
  leave();
  player.pause();
  haptic('heavy');
  const size = native && sized(shorter());
  const mine = job = new AbortController(), live = () => job === mine;
  const say = p => live() && status(`Đang xuất ${Math.round(p * 100)}%, giữ app mở`, { progress: p, action: 'Hủy', onAction: () => mine.abort() });
  const why = []; // what went wrong, for a picture of the screen sent to whoever repairs this
  let freed = false; // the preview gave up its videos
  const snap = structuredClone(cues), look = { ...style }, shots = moves, cuts = structuredClone(edit); // edits made while exporting must not change half the video
  $('#export').disabled = $('#again').disabled = true;
  const busy = on => { $('#editor').classList.toggle('exporting', on); for (const id of ['#head', '#controls', '#dock']) $(id).inert = on; };
  busy(true);
  say(0);
  try {
    await awake(true);
    const pins = T.zooms(cuts), both = { signal: mine.signal, onProgress: say, camera: shots.length || pins.length ? t => zoomAt(shots, t) * T.ramp(pins, t) : undefined,
      drawOverlay: (ctx, t, w, h, frame) => drawCaption(ctx, w, h, t, snap, look, matte && (() => cutout(matte, (c, a, b) => c.drawImage(frame, 0, 0, a, b)))) };
    if (native) {
      const lanes = { shots: T.shots(cuts), sounds: T.sounds(cuts), length: T.lanes(cuts).length };
      const out = await shoot({ edit: lanes, fileOf, size, moves: shots, keys: T.zooms(cuts), grade: gradePlan(cuts, null, false, kinds()), cues: snap.filter(c => !isOff(c)), look, name: file.name.replace(/\.[^.]+$/, '') + ' - caption', signal: mine.signal, onProgress: say });
      if (!live()) return;
      if (!out) return status('Đã hủy xuất.');
      const done = `Xong, ${(out.size / 1e6).toFixed(1)} MB${out.note ? ` (${out.note})` : ''}`, other = ['Chia sẻ', () => passOn(out)];
      const store = () => saveToPhotos(out).then(() => { haptic('success'); status('Đã lưu vào Ảnh.', { ok: true, other }); }, e => { haptic('error'); status(e.message, { error: true, action: 'Lưu vào Ảnh', onAction: store, other }); });
      haptic('success');
      return status(done, { ok: true, action: 'Lưu vào Ảnh', onAction: store, other });
    }
    const plain = T.untouched(cuts, info.duration), length = T.lanes(cuts).length, want = plain ? await pictureOf(file) : { frames: length * 24, secs: length };
    const full = crop() || outputSize(info.width, info.height, 1080);
    const make = (simple, { width, height }, way) => simple ? exportMp4({ ...both, file, size: 1080, quality: 'high', box: crop() })
      : renderEdit({ ...both, shots: T.shots(cuts), sounds: T.sounds(cuts), length, fileOf, size: { width, height }, way });
    const tries = [[plain, 1080], [false, 1080], [false, 1080, true], [false, 720, true]]; // the second is written frame by frame, the others past what the phone says it can, the last with smaller pictures
    let blob, short;
    for (const [k, next] of tries.entries()) {
      try {
        const [simple, , own] = next, size = outputSize(full.width, full.height, short = next[1]), way = own && await pick(size.width, size.height, why);
        if (way === null) throw new Error('encoder: không cách nào chạy');
        blob = await make(simple, size, way);
        if (blob) await verify(blob, want);
        break;
      } catch (e) {
        if (!/không cách nào/.test(e.message)) why.push(e.message.replace(/^.*configuration \(.*$/, 'hỏi: không').replace(/^iPhone.*: /, '').slice(0, 60));
        if (mine.signal.aborted || lost(e) || k === tries.length - 1) throw e;
        // iOS drops the decoder when the app goes to the background, and has only a few: wait until it is back and let go of those of the preview
        while (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
        await awake(true);
        if (!live()) throw e;
        if (!freed) { freed = true; player.reset(); }
        say(0);
        await new Promise(r => setTimeout(r, 1000));
      }
    }
    if (!live()) return;
    if (!blob) return status('Đã hủy xuất.');
    const out = new File([blob], file.name.replace(/\.[^.]+$/, '') + ' - caption.mp4', { type: 'video/mp4' });
    status(`Xong, ${(blob.size / 1e6).toFixed(1)} MB${short < 1080 ? ', cỡ 720p vì máy đang không ghi được 1080p' : ''}`, { ok: true, action: 'Lưu / Chia sẻ', onAction: () => share(out) });
  } catch (e) {
    if (live()) haptic('error');
    if (live() && lost(e)) status(LOST, { error: true, action: 'Chọn lại', onAction: () => choose(project) });
    else if (live()) status('Xuất lỗi: ' + (/decod/i.test(e.message) ? 'iPhone ngừng đọc video giữa chừng. Giữ màn hình sáng, đóng bớt app khác rồi bấm Xuất lại.' : /encoder|mã hóa/i.test(e.message) ? 'iPhone đang không ghi được hình. Tắt hẳn trình duyệt rồi mở lại, hoặc khởi động lại máy, sau đó xuất lại.' : e.message) + (why.length ? ` [${why.join('; ')}]` : ''), { error: true });
  } finally {
    busy(false);
    awake(false);
    if (freed && live()) replay();
    if (live()) { job = null; $('#again').disabled = false; $('#export').disabled = !ready(); if (!cues.length) rebuild(); }
  }
};
async function share(out) {
  if (navigator.canShare?.({ files: [out] })) {
    try { return await navigator.share({ files: [out] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(out), download: out.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- style ---------- */
function restyle() {
  $('#per-label').textContent = style.perCue;
  $('#perCue').parentElement.hidden = $('#accent').parentElement.hidden = story();
  $('#face').parentElement.hidden = $('#leadFace').parentElement.hidden = $('#flat').parentElement.hidden = !story();
  $('#deep').parentElement.hidden = !style.behind;
  stand();
  dialSize();
  write('look', style);
  keep();
  draw();
}
$('#lead').oninput = e => tint('all', e.target.value);
for (const id of ['accent', 'perCue', 'deep']) {
  $('#' + id).oninput = e => {
    style[id] = e.target.type === 'color' ? e.target.value : +e.target.value;
    restyle();
    if (id === 'perCue') { breakLines(words, style.perCue); keep(); rebuild(); }
  };
}
/** Fills both font menus and the library list; again after every change to the library. */
function listFonts() {
  const options = () => Object.entries(FACES).map(([id, f]) => new Option(f.name, id));
  for (const id of ['#face', '#leadFace']) $(id).replaceChildren(...options());
  $('#word-face').replaceChildren(new Option('Font theo kiểu chữ', ''), ...options());
  $('#font-count').textContent = library().length;
  $('#library').replaceChildren(...library().map(([id, f]) => {
    const row = document.createElement('div'), name = document.createElement('span'), drop = document.createElement('button');
    name.textContent = f.name; name.style.fontFamily = `"${f.family}"`;
    drop.textContent = 'Xóa'; drop.ariaLabel = 'Xóa font ' + f.name;
    drop.onclick = async () => {
      if (!confirm(`Xóa font ${f.name}? Từ đang dùng font này sẽ trở về font theo kiểu chữ.`)) return;
      try { await removeFont(id); listFonts(); } catch (e) { $('#font-note').textContent = 'Không xóa được font: ' + e.message; }
    };
    row.append(name, drop);
    return row;
  }));
  dial();
}
/** Sets every control to the current look. */
function dial() {
  for (const id of ['accent', 'lead', 'perCue', 'deep']) $('#' + id).value = style[id];
  for (const id of ['autoZoom', 'behind', 'upper', 'flat', 'sfx']) $('#' + id).checked = !!style[id];
  dialSfx();
  for (const id of ['face', 'leadFace']) $('#' + id).value = FACES[style[id]] ? style[id] : defaults()[id];
  restyle();
}
let adding = []; // the words waiting for the font being added
$('#add-font').onclick = () => { adding = []; $('#font-file').click(); };
$('#word-font').onclick = () => { adding = [...picked]; $('#font-file').click(); };
$('#font-file').onchange = async e => {
  const files = [...e.target.files], target = adding;
  e.target.value = '';
  const { added, note } = await importFonts(files);
  $('#font-note').textContent = note;
  if (target.length) {
    if (added.length) dress(target, added.at(-1));
    if (note) status(note, { error: true });
  }
  listFonts();
};
listFonts();
loadFonts().then(listFonts, () => {}); // storage blocked: the built-in faces remain
for (const id of ['face', 'leadFace']) $('#' + id).onchange = e => { style[id] = e.target.value; restyle(); };
$('#autoZoom').onchange = e => { style.autoZoom = e.target.checked; aim(); restyle(); };
$('#sfx').onchange = e => {
  style.sfx = e.target.checked; restyle(); dialSfx(); rebuild();
  const n = edit?.fx.filter(p => p.auto !== undefined).length;
  if (style.sfx && cues.length && !thinking) advise(n ? `Đã thêm ${n} tiếng vào chữ. Muốn đổi hay bỏ tiếng của chữ nào thì chạm chữ đó trên video.` : 'Chưa có chữ nào để thêm tiếng.');
};
$('#behind').onchange = e => { style.behind = e.target.checked; restyle(); seek(); };
for (const id of ['upper', 'flat']) $('#' + id).onchange = e => { style[id] = e.target.checked; restyle(); };
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach(x => { x.ariaPressed = String(x === b); });
  for (const tab of ['cut', 'style', 'text']) $('#tab-' + tab).hidden = b.dataset.tab !== tab;
  $('#editor').classList.toggle('cutting', cutting());
  strip.many = false; strip.choose(null);
  strip.draw(); draw(); supply();
  haptic('select');
});

// A finger that rests on a button shows it pressed; Safari wants to be listened to for that.
addEventListener('touchstart', () => {}, { passive: true });
// The sliders of the panels are rulers, lit from their zero to where they stand.
function lit(s) {
  const at = v => Math.max(0, Math.min(1, (v - s.min) / (s.max - s.min || 1))), now = at(s.value), zero = at(0);
  s.style.setProperty('--a', Math.min(now, zero) * 100 + '%'); s.style.setProperty('--b', Math.max(now, zero) * 100 + '%'); s.style.setProperty('--z', zero * 100 + '%');
}
const panels = '#grade, #volume, #fades, #cross, #zoom';
const relight = () => document.querySelectorAll(panels).forEach(p => { if (!p.hidden) p.querySelectorAll('input[type=range]').forEach(lit); });
addEventListener('input', e => { if (e.target.type === 'range' && e.target.closest(panels)) lit(e.target); }, true);
new MutationObserver(relight).observe($('#dock'), { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });

// A slider that comes to its middle or to an end is felt.
const felt = new WeakMap();
addEventListener('input', e => {
  const s = e.target;
  if (s.type !== 'range' || s.id === 'seek') return;
  const at = +s.value === 0 && +s.min < 0 ? 'mid' : s.value === s.max ? 'most' : s.value === s.min ? 'least' : '';
  if (at && felt.get(s) !== at) haptic('select');
  felt.set(s, at);
}, true);

// Canvas text does not load @font-face by itself; redraw once every face is in.
Promise.all([loadFaces(), document.fonts.load('700 20px Cap', 'ệ'), document.fonts.load('900 20px Cap', 'ệ')]).then(draw, () => {});
