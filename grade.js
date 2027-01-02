// The panel of colour adjustments, and the plan of colours the iPhone app paints with.
import { CONTROLS, HUES, STRAIGHT, CUBE, GLOW, WINDOW, cube, tableFor, match, skin, inTable, limited, tinted, changes, placed, bend, parseCube, windowAt, logged, colour, drawn, traced, lineArea, offLine, developed, cubeText, plainName, boxArea } from './color.js';
import { lively, nearby, graded, gradedNear, shown } from './engine.js';
import { makePro } from './pro.js';
import { makeAssist } from './assist.js';
import { likeness, colours } from './like.js';
import { grades, addLayer, lanes, gradeTarget } from './timeline.js';
import { haptic } from './lib/core.js';

const $ = s => document.querySelector(s), make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const ICONS = { // 24 by 24, stroked
  bright: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M5 19l1.500-1.500M17.500 6.500 19 5', contrast: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7a5 5 0 0 1 0 10z',
  satur: 'M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3M15.500 14a3.500 3.500 0 0 1-3.500 3.500', glare: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M9 8c0 5 3 7 7 6M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1',
  sharpen: 'M12 4 3 20h18z', clarity: 'M12 4 3 20h18zM12 4v16', curve: 'M4 4h16v16H4zM7 17c6 0 4-10 10-10', highlight: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M13 7a5 5 0 0 1 4 4',
  shadow: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M13 8h6M13 12h7M13 16h6', white: 'M3 5h18v14H3zM7 9v6h1M12 12v3M16 13v2', black: 'M3 5h18v14H3zM7 8v8M12 13v3M16 14v2',
  temp: 'M10 14V4h4v10a4.500 4.500 0 1 1-4 0M12 11v7', tint: 'M9 6a6 6 0 1 0 0 12A6 6 0 0 0 9 6M15 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M10 10h4M10 14h4',
  vibrance: 'M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3M12 11v7M8.500 14.500h7', glow: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 1.500v.1M12 22.500v.1M1.500 12h.1M22.500 12h.1',
  log: 'M4 5h16v14H4zM7 15h2l2-6 3 8 1.500-4H17', halation: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M5 6a9.500 9.500 0 0 0 0 12M19 6a9.500 9.500 0 0 1 0 12', mist: 'M4 8c3-2 5 2 8 0s5-2 8 0M4 13c3-2 5 2 8 0s5-2 8 0M4 18c3-2 5 2 8 0s5-2 8 0',
  skin: 'M12 3c-4 0-6 3-6 7 0 5 3 10 6 10s6-5 6-10c0-4-2-7-6-7M9.500 10h.1M14.500 10h.1M10 15c1.300 1 2.700 1 4 0', blur: 'M12 4a8 8 0 1 0 0 16M15 5h.1M18 8h.1M19.500 12h.1M18 16h.1M15 19h.1M14 12h.1M12 8h.1M12 16h.1',
  part: 'M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M3 20c0-4 2.500-6 6-6s6 2 6 6M18 4v16M21 4v16', window: 'M12 6c-5 0-8 2.700-8 6s3 6 8 6 8-2.700 8-6-3-6-8-6M12 10v4M10 12h4', key: 'M14 5l5 5M16.500 7.500 8 16l-4 4M12.500 6.500l5 5M8 16l-1.500-1.500 7-7',
  fringe: 'M9 6a6 6 0 1 0 0 12A6 6 0 0 0 9 6M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12',
  fade: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M4 9h16M3 13h18M5 17h14', vignette: 'M4 4h16v16H4zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10', grain: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9h.1M15 9h.1M12 12h.1M9 15h.1M15 15h.1'
};

/* ---------- imported tables, kept on this device for every project ---------- */
const DELOG = 'Delog Apple Log → Rec.709 (15 Pro Max)'; // stands among the tables, but is worked out from the light by ios/Log.swift, finer than any table
const stored = () => { try { return JSON.parse(localStorage.getItem('luts')) || {}; } catch { return {}; } };
const known = new Map();
function lutOf(name) {
  if (!name) return null;
  if (!known.has(name)) { const l = stored()[name]; if (!l) return null; const bytes = Uint8Array.from(atob(l.data), c => c.charCodeAt(0)); known.set(name, { size: l.size, data: l.deep ? new Uint16Array(bytes.buffer) : bytes }); }
  return known.get(name);
}
function addLut(name, { size, data }) {
  const bytes = new Uint8Array(data.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  localStorage.setItem('luts', JSON.stringify({ ...stored(), [name]: { size, data: btoa(text), deep: true } }));
  known.delete(name);
}
function dropLut(name) { const left = stored(); delete left[name]; localStorage.setItem('luts', JSON.stringify(left)); known.delete(name); made.clear(); }
/** The points of a picture, made small. */
async function pointsOf(url) {
  const img = new Image(); img.src = url; await img.decode();
  const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight)), c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) }), ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/* ---------- the plan ---------- */
const made = new Map(); // tables by their settings: making one takes a moment
function table(key, make) {
  if (!made.has(key)) {
    const bytes = new Uint8Array(make().buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    if (made.size > 32) made.delete(made.keys().next().value);
    made.set(key, btoa(text));
  }
  return made.get(key);
}
/**
 * { side, cubes: { key: base64 of floats }, spans: [{ start, end, cube?, sharpen?, glow? …, part?, window?, key? }] }; a key is a table that is white where it applies.
 * A span with `ground` or `log` stands before all others: that is done to the picture as it was filmed.
 * `lights`: what is done to the light before that (engine.js), with a table for each kind of file: `pro` from its values to its values, `near` the three of gradedNear(), `quiet` against noise, `shown` the way to the screen in place of the usual one.
 * `quick`: with coarser tables, for as long as a dial is moving.
 * `show`: the adjustments whose place is to be shown instead: what they leave alone turns grey.
 */
export function gradePlan(edit, show, quick, kinds = ['plain'], watch = '') {
  const side = quick ? 17 : CUBE, cubes = {}, all = grades(edit), rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const first = all.filter(g => g.color.ground || logged(g.color)).map(({ start, end, color: { ground, log } }) => ({ start, end, ...(ground && { ground: rgb(ground) }), ...(logged({ log }) && { log: { ...log, ev: (log.ev || 0) / 100, warm: (log.warm || 0) / 100, green: (log.green || 0) / 100, bite: (log.bite || 0) / 100 } }) }));
  const bare = ({ pro, space, ...rest }) => rest, lay = (name, rule) => { cubes[name] = table(side + name, rule); return name; }, ruled = (name, rule) => lay(name, () => tableFor(rule, side));
  const where = color => {
    const { part, window, key } = color, set = w => ({ ...w, ...areaOf(w), w: w.w / 100, h: w.h / 100, soft: w.soft / 100, ...(w.also && { also: w.also.map(set) }) });
    return { part, ...(window && { window: set(window) }), ...(color.cover !== undefined && limited(color) && { cover: color.cover / 100 }), ...(key && { key: ruled('key ' + JSON.stringify(key), rgb => Array(3).fill(match(rgb, key))) }) };
  };
  const spans = all.filter(g => changes(bare(g.color)) || g.color === show && limited(show)).map(({ start, end, color }) => {
    const span = { start, end, ...(color.lut && lutOf(color.lut) && { raw: true }), ...placed(color), ...where(color), ...(color === show && limited(color) && { show: true }) };
    if (span.skin) ruled('skin', rgb => Array(3).fill(skin(rgb)));
    if (tinted(color) && (!color.lut || lutOf(color.lut) || tinted({ ...color, lut: undefined }))) { const rest = inTable(color); span.cube = lay(JSON.stringify(rest), () => cube(rest, lutOf(rest.lut), side)); }
    return span;
  });
  const lights = all.flatMap(({ start, end, color: { pro, space, ...color } }) => {
    const out = [], each = f => Object.fromEntries(kinds.map(k => [k, f(k)]));
    if (lively(pro) || pro?.nl || pro?.nc) {
      const { nl, nc, ...p } = pro, name = JSON.stringify(p), near = nearby(p);
      out.push({ start, end, ...where(color), ...((nl || nc) && { quiet: [(nl || 0) / 100, (nc || 0) / 100] }),
        ...(near && { amount: p.near / 100, near: each(k => gradedNear(p, k).map((rule, i) => ruled(`near${i} ${k} ${name}`, rule))) }), ...(lively(p) && !near && { pro: each(k => ruled(`pro ${k} ${name}`, graded(p, k))) }) });
    }
    if (space?.in || space?.tone) { const log = dialsAt(all, start); out.push({ start, end, shown: each(k => ruled(`shown ${k} ${JSON.stringify([space, log])}`, shown(space, k, log))) }); }
    return out;
  });
  if (WATCH[watch]) spans.push({ start: 0, end: 1e9, cube: ruled('watch ' + watch, WATCH[watch]) });
  return { side, cubes, spans: [...first, ...spans], ...(lights.length && { lights }) };
}
/** The outline of a window that is filled as one; the phone draws the others by itself. */
const areaOf = w => w.shape === 'line' ? { points: lineArea(w) } : w.shape === 'box' ? { shape: 'line', points: boxArea(w) } : {};
/** The dials of Delog at t, all layers together, -1 to 1. */
function dialsAt(all, t) {
  const sum = { ev: 0, warm: 0, green: 0, bite: 0 };
  for (const { start, end, color } of all) if (logged(color) && t >= start && t < end) for (const k in sum) sum[k] += (color.log[k] || 0) / 100;
  return sum;
}
const grey = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Shown over the picture while one works, never exported: what is burnt out or drowned, and how bright every place is. */
const FALSE = [[0.02, [0.45, 0, 0.6]], [0.1, [0, 0.2, 0.9]], [0.38, null], [0.44, [0.1, 0.75, 0.2]], [0.52, null], [0.6, [1, 0.55, 0.65]], [0.85, null], [0.97, [1, 0.9, 0.1]], [2, [1, 0.1, 0.1]]];
export const WATCH = { clip: c => c.some(v => v >= 0.992) ? [1, 0.1, 0.1] : c.every(v => v <= 0.012) ? [0.1, 0.3, 1] : Array(3).fill(grey(c)), heat: c => { const y = grey(c); return FALSE.find(([to]) => y < to)[1] || [y, y, y]; } };

/** Everything a table can hold of what the picture goes through at t: { rule: rgb => rgb on the colours as filmed, left: names of what it cannot hold }. In the order of Painter.frame() in ios/Look.swift. `log`: the video is a log recording. */
export function wholeLook(edit, t, log) {
  const all = grades(edit), on = all.filter(g => t >= g.start && t < g.end).map(g => g.color), left = new Set(), dials = dialsAt(all, t), name = k => CONTROLS.find(c => c[0] === k)[1];
  const code = on.some(logged) ? 'log' : log && !on.some(c => c.lut && lutOf(c.lut)) ? 'wide' : 'plain', steps = [], file = code === 'log' || log ? 'log' : 'plain', lit = [], space = on.find(c => c.space?.in || c.space?.tone)?.space;
  for (const c of on) {
    if (c.ground) left.add('Xoá nền');
    if ((c.window || c.part) && changes({ ...c, ground: undefined, log: undefined })) { left.add(c.window ? 'Mask' : 'Tách người'); continue; } // a place, which a table knows nothing of
    for (const k of Object.keys(placed(c))) if (CONTROLS.some(x => x[0] === k)) left.add(name(k));
    if (c.pro?.nl || c.pro?.nc) left.add('Khử nhiễu');
    if (lively(c.pro)) { if (nearby(c.pro)) left.add('Giữ chi tiết sáng tối'); if (c.key) left.add('Hút màu (phần Pro)'); else lit.push(graded(c.pro, file)); }
    if (!tinted(c)) continue;
    const own = inTable(c), lut = lutOf(c.lut);
    steps.push(c.key ? rgb => { const k = match(rgb, c.key), to = colour(rgb, own, lut); return rgb.map((v, i) => v + (to[i] - v) * k); } : rgb => colour(rgb, own, lut));
  }
  const seen = space ? shown(space, file, dials) : rgb => developed(rgb, code, dials), held = c => c.map(v => Math.max(0, Math.min(1, v)));
  return { rule: rgb => steps.reduce((c, step) => step(c), held(seen(lit.reduce((c, step) => held(step(c)), rgb)))), left: [...left], log: space?.in ? space.in === 'log' : file === 'log', empty: !steps.length && !lit.length && !space && !on.some(logged) };
}

/* ---------- the panel ---------- */
/**
 * `edit()`, `time()`, `sel()` (the chosen piece), `length()`; `preview(quick)` shows the edit as it is now; `commit()` keeps it;
 * `choose(sel)` chooses on the strip; `fail(text)`; `redraw()` draws what lies over the picture; `bare(on)` shows it without colours; `taste(x, y)` is the colour of the picture there;
 * `follow(window, from, to, told)` finds the path of what is in the window; `log()`: whether the video is a log recording;
 * `scope(before)`: the picture on show as it is, { width, height, data }, or null;
 * `still()`: the address of the picture on show before the adjustments; `give(file)` hands a file to other apps; `title()`: the name of the video.
 * `ai`: { source(t), frame(), copy(what), save(pictures), undo(), id(), seek(t) } for the tab of advice, see assist.js.
 */
export function makeGrade({ edit, time, sel, length, preview, commit, choose, fail, redraw, bare, taste, follow, log, still: shownNow, give, title, scope, ai }) {
  const box = $('#grade'), dial = $('#grade-value'), name = $('#grade-name'), extra = $('#grade-extra'), rail = $('#grade-controls');
  let control = 'bright', hue = 0, channel = 'all', waiting = 0, seen = false, aiming = false, copied = null, plain = false, chasing = null; // seen: the place is shown; aiming: the next tap on the picture picks a colour
  let mode = '', starting = false; // '' whole pictures; 'window', 'person' or 'back' the panel of one of them, 'part' before it is said which; `starting`: a new mask, not drawn yet
  let sketching = false, stroke = null, node = -1; // drawing a window with the finger; the stroke so far; the point of the line that is chosen

  /** The piece being adjusted (see gradeTarget); null before the first change. */
  const target = () => starting && !sel() ? null : gradeTarget(edit(), mode, sel(), time());
  const color = () => target()?.p.color || {};
  /** Changes the colours; a copy is written each time, as the halves of a cut piece share theirs. */
  function set(fn) {
    let on = target();
    const added = !on;
    if (added) {
      const s = sel(), clip = mode && ['main', 'over'].includes(s?.lane) ? lanes(edit())[s.lane][s.i] : null; // what is made of a chosen clip lasts as long as it
      on = { ...addLayer(edit(), clip ? clip.at : 0, clip ? clip.to - clip.from : length()), p: edit().adjust.at(-1) };
    }
    plain = false; // a change is there to be seen
    const next = structuredClone(on.p.color || {});
    if (mode === 'person' || mode === 'back') next.part = mode;
    fn(next);
    on.p.color = next;
    starting = false;
    if (added && mode) choose({ lane: on.lane, i: on.i }); // so that the panel stays on it
    waiting ||= setTimeout(() => { waiting = 0; preview(true); }, 60);
  }
  const done = () => { clearTimeout(waiting); waiting = 0; commit(); show(); };

  function slider(label, value, min, max, put, step = 1) {
    const row = make('label'), input = make('input'), out = make('output', '', value);
    Object.assign(input, { type: 'range', min, max, step, value });
    input.oninput = () => { out.textContent = input.value; set(c => put(c, +input.value)); };
    input.onchange = done;
    row.append(make('span', '', label), out, input);
    return row;
  }
  /** A row of buttons; `seg`: one of them is always the chosen one. */
  function chips(list, chosen, pick, seg) {
    const row = make('div', seg ? 'chips seg' : 'chips');
    list.forEach(([key, text, paint]) => {
      const b = make('button', '', text);
      if (paint) { b.style.background = paint; b.classList.add('dot'); b.ariaLabel = paint; }
      b.ariaPressed = String(key === chosen);
      b.onclick = () => { haptic('select'); pick(key); show(); };
      row.append(b);
    });
    return row;
  }
  let watched = '';
  const pro = makePro($('#pro'), { color, set, done, slider, chips, scope, watch: k => { if (k !== undefined) { watched = k; preview(); } return watched; } });
  const assist = makeAssist($('#ai'), { ...ai, points: async url => colours(await pointsOf(url)), color, set, done, time, where: () => titled(target()), at: t => grades(edit()).filter(g => t >= g.start && (t < g.end || g.end >= length() - 0.05)).map(g => g.color), async frame() { if (plain) { see(false); await new Promise(r => setTimeout(r, 200)); } return ai.frame(); } });
  function graph() {
    const c = make('canvas'), ctx = c.getContext('2d'), size = 160, pad = 10, ink = { all: '#fff', r: '#ff6b6b', g: '#4ade80', b: '#60a5fa' };
    c.width = c.height = size; c.ariaLabel = 'Đồ thị màu';
    const points = () => color().curve?.[channel] || STRAIGHT, x = v => pad + v * (size - 2 * pad), y = v => size - pad - v * (size - 2 * pad);
    function paint() {
      ctx.clearRect(0, 0, size, size); ctx.strokeStyle = '#444'; ctx.lineWidth = 1;
      for (const v of STRAIGHT) { ctx.beginPath(); ctx.moveTo(x(v), y(0)); ctx.lineTo(x(v), y(1)); ctx.moveTo(x(0), y(v)); ctx.lineTo(x(1), y(v)); ctx.stroke(); }
      ctx.strokeStyle = ctx.fillStyle = ink[channel]; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 64; i++) ctx.lineTo(x(i / 64), y(bend(points(), i / 64)));
      ctx.stroke();
      points().forEach((v, i) => { ctx.beginPath(); ctx.arc(x(i / 4), y(v), 5, 0, 7); ctx.fill(); });
    }
    c.onpointerdown = e => {
      const r = c.getBoundingClientRect(), at = e => [(e.clientX - r.left) / r.width * size, (e.clientY - r.top) / r.height * size];
      const i = Math.max(0, Math.min(4, Math.round((at(e)[0] - pad) / (size - 2 * pad) * 4)));
      const move = e => { const v = Math.max(0, Math.min(1, (size - pad - at(e)[1]) / (size - 2 * pad))); set(k => { k.curve ??= {}; k.curve[channel] = points().with(i, v); }); paint(); };
      c.setPointerCapture(e.pointerId); move(e);
      c.onpointermove = move;
      c.onpointerup = c.onpointercancel = () => { c.onpointermove = c.onpointerup = c.onpointercancel = null; done(); };
    };
    paint();
    return c;
  }

  /** Whether the place where it applies is shown in place of the picture. */
  const peek = () => { const b = chips([[true, 'Xem vùng được chỉnh']], seen, () => { seen = !seen; preview(); }); return b; };
  function windowDials(now) {
    const w = now.window, put = (k, v) => c => { c.window = { ...WINDOW, ...c.window, [k]: v }; }, dialOf = (text, k, min, max) => slider(text, w[k], min, max, (c, v) => put(k, v)(c));
    extra.append(chips([['round', 'Tròn'], ['box', 'Chữ nhật'], ['band', 'Dải chuyển'], ['line', 'Đường vẽ']], sketching ? 'line' : w?.shape, k => {
      sketching = k === 'line' && !w?.points; node = -1;
      if (sketching) return;
      set(put('shape', k)); done();
    }, true));
    if (sketching) return extra.append(make('p', 'hint', 'Vuốt trên hình để vẽ một đường: phần phía dưới được chỉnh. Khoanh kín một vòng thì chỉnh bên trong.'));
    if (!w) return extra.append(make('p', 'hint', 'Chọn hình mask. Tạo xong thì chỉnh sáng, tương phản… cho riêng vùng đó bằng các nút ở hàng dưới.'));
    const chase = chips([['on', chasing !== null ? `Đang bám ${Math.round(chasing * 100)}%` : w.path ? 'Bám lại' : 'Bám theo']], w.path && 'on', () => track(w)), line = w.shape === 'line', hint = w.path ? 'Vùng đang chạy theo vật. Nếu cắt hay dời đoạn sau đó thì bấm Bám lại.' : line ? 'Kéo điểm để nắn đường, chạm vào đường để thêm điểm, kéo chỗ khác để dời cả vùng.' : 'Kéo trên hình để dời vùng. Đặt vùng lên mặt hoặc vật rồi bấm Bám theo.';
    Object.assign(chase.querySelector('button'), { id: 'chase', disabled: chasing !== null });
    if (w.path && chasing === null) { const off = make('button', '', 'Đứng yên'); off.onclick = () => { set(c => { c.window = still(c.window); }); done(); }; chase.append(off); }
    const sides = chips([[false, 'Chỉnh bên trong'], [true, 'Chỉnh bên ngoài']], !!w.out, v => { set(put('out', v)); done(); }, true);
    if (!line) return extra.append(chase, make('p', 'hint', hint), sides,
      ...(w.shape === 'round' || w.shape === 'box' ? [dialOf('Rộng', 'w', 5, 200), dialOf('Cao', 'h', 5, 200)] : []), dialOf('Xoay', 'turn', -180, 180), dialOf('Viền mềm', 'soft', 0, 100), ...joined(now), peek());
    const tools = chips([['again', 'Vẽ lại'], ['drop', 'Xoá điểm'], ['curve', 'Cong'], ['out', 'Đảo vùng']], null, k => {
      if (k === 'again') { sketching = true; node = -1; redraw(); return; }
      if (k === 'drop') { const i = node; node = -1; set(c => { c.window = { ...c.window, points: c.window.points.filter((p, n) => n !== i) }; }); }
      else set(put(k, !w[k]));
      done();
    });
    tools.children[1].disabled = !(node >= 0 && node < w.points.length && w.points.length > 2);
    tools.children[2].ariaPressed = String(!!w.curve); tools.children[3].ariaPressed = String(!!w.out);
    chase.append(...peek().children); // one row for both
    extra.append(tools, dialOf('Viền mềm', 'soft', 0, 100), ...joined(now), chase, make('p', 'hint', hint));
  }
  /** How much of the mask is laid on, and the masks it is put together with: the one so far is set aside and a new one begun, which joins it in the chosen way. */
  function joined(now) {
    const w = now.window, count = w.also?.length || 0, begin = op => { const { also = [], ...one } = w; set(c => { c.window = { ...WINDOW, op, also: [...also, one] }; }); node = -1; done(); };
    const add = chips([['add', '+ Cộng'], ['sub', '− Trừ'], ['and', 'Giao'], ['xor', 'Loại trừ']], count ? w.op : null, op => { if (count) { set(c => { c.window = { ...c.window, op }; }); done(); } else begin(op); });
    if (count) { const more = make('button', '', '+ Vùng'), back = make('button', '', 'Bỏ vùng này'); more.onclick = () => begin('add'); back.onclick = () => { set(c => { const { also } = c.window; c.window = { ...also.at(-1), ...(also.length > 1 && { also: also.slice(0, -1) }) }; }); done(); }; add.append(more, back); }
    return [slider('Độ đậm mask', now.cover ?? 100, 0, 100, (c, v) => { c.cover = v; if (v === 100) delete c.cover; }), make('p', 'hint', count ? `Đang ghép ${count + 1} vùng. Kiểu ghép của vùng này:` : 'Ghép thêm một vùng:'), add];
  }
  /** The window where it stands now, following nothing any more. */
  const still = w => { const { path, ...rest } = windowAt(w, time()); return { ...rest, w: Math.round(rest.w), h: Math.round(rest.h) }; };
  async function track(w) {
    const on = target(), l = on.lane === 'main' ? lanes(edit()).main[on.i] : on.p, id = on.p, t = time(), box = still(w);
    chasing = 0; show();
    try {
      const { points, start, step } = await follow(box, l.at, Math.min(length(), l.at + l.to - l.from), p => { chasing = p; const b = extra.querySelector('#chase'); if (b) b.textContent = `Đang bám ${Math.round(p * 100)}%`; });
      chasing = null;
      if (target()?.p !== id) return show(); // something else is being adjusted by now
      const at = windowAt({ ...box, path: { points, start, step, at: [0, 0] }, x: 0, y: 0 }, t);
      set(c => { c.window = { ...box, path: { points, start, step, at: [at.x, at.y] } }; }); done();
    } catch (e) { chasing = null; show(); fail('Không bám theo được: ' + e.message); }
  }
  function logDials(now) {
    const l = now.log || {}, put = (k, v) => c => { c.log = { ...c.log, [k]: v }; }, known = log();
    extra.append(chips([['', 'Màu gốc'], ['on', 'Delog Rec.709']], l.mode === 'on' ? 'on' : '', k => { set(put('mode', k)); done(); }, true),
      make('p', 'hint', l.mode === 'on' ? 'Đã chuyển Apple Log sang màu chuẩn. Các nút dưới chỉnh trên ánh sáng gốc nên ít gãy màu.' : known ? 'Video này là Apple Log, đang giữ đúng màu file gốc.' : 'Video này không mang nhãn Apple Log. Chỉ bật Delog khi hình xám nhạt vì quay log.'));
    if (l.mode !== 'on') return;
    extra.append(...[['Phơi sáng', 'ev'], ['Nhiệt độ', 'warm'], ['Tông màu', 'green'], ['Tương phản', 'bite']].map(([text, k]) => slider(text, l[k] || 0, -100, 100, (c, v) => put(k, v)(c))));
  }
  function keyDials(now) {
    const light = now.key?.light, turn = l => set(c => { c.key = { rgb: [0.5, 0.5, 0.5], ...c.key, light: l }; });
    extra.append(chips([['', 'Theo màu'], ['light', 'Theo độ sáng']], light ? 'light' : '', k => { aiming = false; if (k && !light) turn([0, 40]); else if (!k && light) set(c => { delete c.key; }); done(); }, true));
    if (light) return extra.append(slider('Từ độ sáng', light[0], 0, 100, (c, v) => { c.key = { ...c.key, light: [Math.min(v, c.key.light[1]), c.key.light[1]] }; }), slider('Đến độ sáng', light[1], 0, 100, (c, v) => { c.key = { ...c.key, light: [c.key.light[0], Math.max(v, c.key.light[0])] }; }),
      slider('Viền mềm', now.key.soft ?? 40, 0, 100, (c, v) => { c.key = { ...c.key, soft: v }; }), peek());
    const pick = chips([['pick', now.key ? 'Hút lại' : 'Hút màu']], aiming && 'pick', () => { aiming = !aiming; });
    if (now.key) { const dot = make('i', 'swatch'); dot.style.background = `rgb(${now.key.rgb.map(v => Math.round(v * 255))})`; pick.prepend(dot); }
    extra.append(pick, make('p', 'hint', aiming ? 'Chạm vào màu cần chỉnh trên hình.' : now.key ? 'Mọi tinh chỉnh chỉ áp dụng cho màu này.' : 'Hút một màu trên hình để chỉ chỉnh màu đó.'));
    if (!now.key) return;
    const put = (k, v) => c => { c.key = { ...c.key, [k]: v }; };
    extra.append(slider('Độ rộng màu', now.key.wide ?? 30, 1, 100, (c, v) => put('wide', v)(c)), slider('Viền mềm', now.key.soft ?? 40, 0, 100, (c, v) => put('soft', v)(c)), peek(),
      chips([['off', 'Bỏ hút màu']], '', () => { set(c => { delete c.key; }); done(); }));
  }

  const titled = on => mode ? (mode === 'window' ? 'Mask' : 'Tách người') : !on ? 'Chỉnh màu · lớp mới' : on.lane === 'adjust' ? `Lớp chỉnh màu ${on.p.row + 1}` : 'Chỉnh màu đoạn đang chọn';
  function show() {
    if (box.hidden) return;
    if (box.dataset.view === 'pro') pro.show();
    if (box.dataset.view === 'ai') assist.show();
    const on = target(), base = mode === 'window' ? 'window' : mode ? 'part' : '';
    if (mode && !on) control = base; // there is nothing to adjust until it is made
    if (control !== 'key') aiming = false;
    if (control !== 'window') { sketching = false; node = -1; }
    redraw();
    const now = color(), list = Object.keys(stored()), info = CONTROLS.find(c => c[0] === control);
    $('#grade-title').textContent = titled(on);
    $('#grade-drop').hidden = !on || !mode && on.lane !== 'adjust';
    $('#grade-drop').textContent = mode === 'window' ? 'Xoá mask' : mode ? 'Bỏ tách' : 'Xoá lớp';
    $('#grade-new').hidden = !!mode && mode !== 'window'; $('#grade-new').textContent = mode ? '+ Mask' : '+ Lớp';
    $('#bare').hidden = false; label();
    $('#grade-all').hidden = !!mode || !on || on.lane === 'adjust';
    name.textContent = info[1];
    box.dataset.control = control;
    const select = $('#lut');
    select.replaceChildren(new Option('Không dùng LUT', ''), new Option(DELOG, 'delog:'), ...list.map(n => new Option(n, n)));
    select.value = list.includes(now.lut) ? now.lut : logged(now) ? 'delog:' : '';
    $('#lut-drop').hidden = !list.includes(now.lut);
    $('#lut-strength').replaceChildren(...(now.lut ? [slider('Độ mạnh LUT', now.strength ?? 100, 0, 100, (c, v) => { c.strength = v; })] : []));
    dial.replaceChildren(...(info[2] === undefined ? [] : [info[2] < 0 ? slider(info[1], Math.round((now[control] || 0) / 2), info[2] / 2, info[3] / 2, (c, v) => { c[control] = v * 2; }) : slider(info[1], now[control] || 0, info[2], info[3], (c, v) => { c[control] = v; })]));
    extra.replaceChildren();
    if (control === 'hsl') {
      extra.append(chips(HUES.map(([paint], i) => [i, '', paint]), hue, i => { hue = i; }),
        ...['Màu sắc', 'Bão hoà', 'Độ sáng'].map((label, k) => slider(label, now.hsl?.[hue]?.[k] || 0, -100, 100, (c, v) => { c.hsl ??= []; c.hsl[hue] = [0, 1, 2].map(n => n === k ? v : c.hsl[hue]?.[n] || 0); })));
    }
    if (control === 'curve') extra.append(chips([['all', 'Tổng'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']], channel, k => { channel = k; }, true), graph());
    if (control === 'grain' && now.grain) extra.append(slider('Cỡ hạt', now.grainSize ?? 0, 0, 100, (c, v) => { c.grainSize = v; if (!v) delete c.grainSize; }));
    if (control === 'glow' && now.glow) extra.append(slider('Độ lan', now.glowSize ?? GLOW.size, 1, 100, (c, v) => { c.glowSize = v; }), slider('Ngưỡng sáng', now.glowFrom ?? GLOW.from, 0, 95, (c, v) => { c.glowFrom = v; }),
      chips([[undefined, '', '#fff'], ...HUES.map(([paint], i) => [i, '', paint])], now.glowHue, i => { set(c => { if (i === undefined) delete c.glowHue; else c.glowHue = i; }); done(); }));
    if (control === 'part') {
      extra.append(chips([['person', 'Người'], ['back', 'Nền']], mode, k => { mode = k; if (!target()) { set(() => {}); done(); } }, true),
        make('p', 'hint', on ? 'Chỉnh sáng, tương phản… cho riêng phần này bằng các nút ở hàng dưới.' : 'Chọn phần muốn chỉnh.'), ...(on ? [peek()] : []));
      if (mode === 'back' && on) extra.append(make('p', 'hint', now.ground ? 'Nền đã được xoá và thay bằng màu này.' : 'Xoá nền, thay bằng màu:'),
        chips([...(now.ground ? [['', 'Giữ nền']] : []), ...['#000000', '#ffffff', '#00b140', ...HUES.map(([paint]) => paint)].map(p => [p, '', p])], now.ground || '', k => { set(c => { if (k) c.ground = k; else delete c.ground; }); done(); }));
    }
    if (control === 'log') logDials(now);
    if (control === 'window') windowDials(now);
    if (control === 'key') keyDials(now);
    const kept = Object.keys(looks()), shelf = $('#look');
    shelf.replaceChildren(new Option(kept.length ? 'Look đã lưu…' : 'Chưa lưu look nào', ''), ...kept.map(n => new Option(n, n)));
    shelf.value = kept.includes(worn) ? worn : ''; $('#look-drop').hidden = !shelf.value; $('#grade-paste').disabled = !copied;
    rail.querySelectorAll('button').forEach(b => {
      const k = b.dataset.control, set = k === 'hsl' ? now.hsl?.some(h => h?.some(Boolean)) : k === 'curve' ? Object.values(now.curve || {}).some(c => c.some((v, i) => v !== STRAIGHT[i])) : k === 'log' ? logged(now) : !!now[k] || k === 'part' && !!now.ground;
      b.ariaPressed = String(k === control); b.classList.toggle('set', set && k !== base);
      b.hidden = mode ? ['key', 'log', base === 'window' ? 'part' : 'window'].includes(k) : ['part', 'window'].includes(k);
      b.disabled = !!mode && !on && k !== base; b.style.order = k === base ? -1 : 0;
    });
  }

  rail.append(...CONTROLS.map(([key, text]) => {
    const b = make('button');
    b.dataset.control = key;
    b.innerHTML = key === 'hsl' ? '<b>HSL</b>' : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[key]}"/></svg>`;
    b.append(make('span', '', key === 'part' || key === 'window' ? 'Vùng' : text));
    b.onclick = () => {
      control = key; haptic('select'); show();
      box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); // what belongs to it fades in
      rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    };
    return b;
  }));
  $('#lut').onchange = e => { const v = e.target.value; set(c => { if (v && v !== 'delog:') { c.lut = v; return; } if (v) c.log = { ...c.log, mode: 'on' }; else if (!c.lut) delete c.log; delete c.lut; delete c.strength; }); done(); };
  const tell = text => { $('#lut-note').textContent = text; $('#lut-note').hidden = !text; };
  $('#lut-drop').onclick = () => { const name = color().lut; if (!name || !confirm(`Xoá LUT “${name}”? Mọi video đang dùng LUT này sẽ mất màu đó.`)) return; dropLut(name); set(c => { delete c.lut; delete c.strength; }); done(); };
  $('#lut-photo').onclick = () => $('#lut-picture').click();
  $('#lut-picture').onchange = async e => {
    const [f] = e.target.files, button = $('#lut-photo'), url = f && URL.createObjectURL(f);
    e.target.value = '';
    if (!f) return;
    button.disabled = true; tell('Đang so màu với ảnh…');
    try {
      const t = time(), flat = log() && !grades(edit()).some(g => t >= g.start && t < g.end && logged(g.color));
      if (flat) { set(c => { c.log = { ...c.log, mode: 'on' }; }); done(); await new Promise(r => setTimeout(r, 1000)); } // a look is meant for ordinary colours, not for grey log
      const now = await shownNow(), id = target()?.p;
      if (!now) throw new Error('chưa lấy được khung hình đang xem.');
      const from = colours(await pointsOf(now)), to = colours(await pointsOf(url));
      if (from.length < 300 || to.length < 300) throw new Error('khung hình hoặc ảnh mẫu quá tối.');
      if (target()?.p !== id) return tell(''); // something else is being adjusted by now
      const { lut, strength, ...own } = inTable(color()), like = likeness(from.map(c => colour(c, own)), to); // the table comes after the dials of the same layer
      let n = 1; while (stored()[`Theo ảnh ${n}`]) n++;
      addLut(`Theo ảnh ${n}`, like); made.clear();
      set(c => { c.lut = `Theo ảnh ${n}`; delete c.strength; }); done();
      tell((flat ? 'Đã bật Delog trước khi lấy màu. ' : '') + (like.alike < 0.45 ? 'Ảnh mẫu khá khác cảnh này nên màu chỉ ngả nhẹ theo ảnh. Muốn giống hơn, dừng ở cảnh có màu gần với ảnh rồi tạo lại.' : 'Đã tạo màu theo ảnh. Kéo Độ mạnh LUT để tăng giảm.'));
    } catch (err) { tell(''); fail('Không tạo được màu theo ảnh: ' + (err.name === 'QuotaExceededError' ? 'bộ nhớ LUT đã đầy, xoá bớt LUT cũ.' : err.name === 'EncodingError' ? 'không đọc được ảnh này.' : err.message)); }
    finally { URL.revokeObjectURL(url); button.disabled = false; }
  };
  $('#lut-save').onclick = async () => {
    const look = wholeLook(edit(), time(), log());
    if (look.empty) return tell(look.left.length ? `Ở khung hình này chỉ có ${look.left.join(', ')}, LUT không chứa được.` : 'Khung hình này chưa có tinh chỉnh nào để xuất.');
    const label = prompt('Đặt tên cho file LUT', plainName(title()))?.trim();
    if (!label) return;
    const file = plainName(label);
    tell('Đang tạo LUT…'); await new Promise(r => setTimeout(r, 30));
    try {
      await give(new File([cubeText(look.rule, file)], file + '.cube', { type: 'application/octet-stream' }));
      tell(`LUT này dành cho hình quay ${look.log ? 'Apple Log' : 'màu thường (Rec.709)'}.${look.left.length ? ` Không có trong LUT: ${look.left.join(', ')}.` : ''} Lưu vào Tệp, rồi trong Blackmagic Camera vào Settings → LUTs để nạp.`);
    } catch (e) { tell(''); fail('Không xuất được LUT: ' + e.message); }
  };
  $('#lut-add').onclick = () => $('#lut-file').click();
  $('#lut-file').onchange = async e => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) try {
      const label = f.name.replace(/\.cube$/i, '');
      addLut(label, parseCube(await f.text()));
      made.clear();
      set(c => { c.lut = label; });
      done();
    } catch (err) { fail(`Không nạp được ${f.name}: ${err.name === 'QuotaExceededError' ? 'bộ nhớ LUT đã đầy' : err.message}`); }
  };
  /* Looks: all adjustments under a name, kept on this device for every project. */
  let worn = '';
  const looks = () => { try { return JSON.parse(localStorage.getItem('looks')) || {}; } catch { return {}; } };
  /** The adjustments without what belongs to this one video: the way a window took through it. */
  const portable = c => { const copy = structuredClone(c); for (const w of [copy.window, ...copy.window?.also || []]) if (w) delete w.path; return copy; };
  const wear = look => { set(c => { for (const k of Object.keys(c)) delete c[k]; Object.assign(c, structuredClone(look)); }); done(); };
  $('#look').onchange = e => { worn = e.target.value; if (worn) wear(looks()[worn]); else show(); };
  $('#look-keep').onclick = () => {
    if (!changes(color())) return fail('Chưa có tinh chỉnh nào để lưu.');
    const label = prompt('Đặt tên cho look này')?.trim();
    if (!label || looks()[label] && !confirm(`Đã có look “${label}”. Ghi đè?`)) return;
    try { localStorage.setItem('looks', JSON.stringify({ ...looks(), [label]: portable(color()) })); worn = label; } catch { fail('Không lưu được look trên máy này.'); }
    show();
  };
  $('#look-drop').onclick = () => { if (!confirm(`Xoá look “${worn}”?`)) return; const all = looks(); delete all[worn]; localStorage.setItem('looks', JSON.stringify(all)); worn = ''; show(); };
  $('#grade-copy').onclick = () => { copied = portable(color()); show(); };
  $('#grade-paste').onclick = () => wear(copied);

  /* The finger on the picture while this panel is open: picks a colour, moves the window, or shows the picture without colours as long as it rests there. */
  const frame = $('#frame');
  frame.addEventListener('touchstart', e => { if (!box.hidden) e.preventDefault(); }, { passive: false }); // or iOS takes a resting finger for selecting text and ends its touch
  frame.addEventListener('click', e => { if (!box.hidden) e.stopPropagation(); }, true);
  frame.addEventListener('pointerdown', e => {
    if (box.hidden) return;
    e.stopPropagation(); e.preventDefault();
    const r = frame.getBoundingClientRect(), at = e => [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height], inside = v => Math.max(0, Math.min(1, v));
    if (control === 'key' && aiming) {
      taste(...at(e)).then(rgb => { if (!rgb) return fail('Chưa đọc được màu, thử lại nhé.'); aiming = false; set(c => { c.key = { ...c.key, rgb }; }); done(); }, () => fail('Chưa đọc được màu, thử lại nhé.'));
      return;
    }
    frame.setPointerCapture(e.pointerId);
    const w = masking() && color().window, [x, y] = at(e);
    const follow = (move, end) => { frame.onpointermove = ev => move(...at(ev)); frame.onpointerup = frame.onpointercancel = () => { frame.onpointermove = frame.onpointerup = frame.onpointercancel = null; end(); }; };
    if (masking() && sketching) { // the finger draws the line
      stroke = [[x, y]];
      return follow((a, b) => { stroke.push([inside(a), inside(b)]); soon(); }, () => {
        const shape = drawn(stroke, r.height / r.width);
        stroke = null;
        if (!shape) return redraw();
        sketching = false;
        set(c => { const { path, ...old } = c.window || {}; c.window = { ...WINDOW, ...old, shape: 'line', soft: old.soft ?? 12, ...shape }; });
        haptic('success'); done();
      });
    }
    if (w?.shape === 'line' && grab(w, [x, y], r, follow)) return;
    let moved = false, centred = '';
    const middle = v => Math.abs(v - 0.5) < 0.02 ? 0.5 : v;
    bare(true); // a finger that rests looks at the picture as it was filmed; one that moves takes the window along
    if (w) frame.onpointermove = e => { const [a, b] = at(e); if (!moved && Math.hypot(a - x, b - y) < 0.02) return; if (!moved) { moved = true; bare(plain); } const nx = w.path ? w.x + a - x : middle(inside(w.x + a - x)), ny = w.path ? w.y + b - y : middle(inside(w.y + b - y)), on = `${nx === 0.5}${ny === 0.5}`; if (on !== centred && on.includes('true')) haptic('select'); centred = on; set(c => { c.window = { ...c.window, x: nx, y: ny }; }); soon(); };
    frame.onpointerup = frame.onpointercancel = () => { frame.onpointermove = frame.onpointerup = frame.onpointercancel = null; if (moved) done(); else bare(plain); };
  }, true);
  let due = 0;
  const soon = () => { due ||= requestAnimationFrame(() => { due = 0; redraw(); }); };
  /** Whether the finger and the outline are the mask's: not while the filter tab is up. */
  const masking = () => control === 'window' && box.dataset.view === 'adjust';
  /** Where the window stands now: its points on the frame, and the way back from there. */
  function placedAt(w) {
    const now = windowAt(w, time()), size = now.w / w.w;
    return { now, size, on: ([dx, dy]) => [now.x + dx * size, now.y + dy * size], off: ([a, b]) => [(a - now.x) / size, (b - now.y) / size] };
  }
  /** A finger on a point of the line drags it; on the line between two, it makes a new point there. */
  function grab(w, finger, r, follow) {
    const { on, off } = placedAt(w), tall = r.height / r.width, near = p => Math.hypot(p[0] - finger[0], (p[1] - finger[1]) * tall) * r.width;
    let i = w.points.map(p => near(on(p))).reduce((best, d, n, all) => d < all[best] ? n : best, 0), points = w.points;
    if (near(on(points[i])) > 26) {
      const steps = 12, line = traced(points, w.closed, w.curve, steps).map(on), ring = w.closed ? [...line, line[0]] : line;
      const k = ring.findIndex((p, n) => n && offLine(finger, ring[n - 1], p, tall) * r.width < 18);
      if (k < 0) return false;
      i = Math.floor((k - 1) / steps) + 1;
      points = points.toSpliced(i, 0, off(finger));
      set(c => { c.window = { ...c.window, points }; });
    }
    node = i; haptic('select'); redraw();
    let moved = points !== w.points;
    follow((a, b) => { moved = true; points = points.with(i, off([a, b])); set(c => { c.window = { ...c.window, points }; }); soon(); }, () => { if (moved) done(); else show(); });
    return true;
  }
  /** The drawn window over the picture: the chosen side tinted, the line, its points, and how far the soft edge reaches. */
  function outlineLine(ctx, w) {
    const { now, size, on } = placedAt(w), { width: W, height: H } = ctx.canvas, px = W / (ctx.canvas.clientWidth || W), to = p => { const [a, b] = on(p); return [a * W, b * H]; };
    const path = (list, close) => { list.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...to(p))); if (close) ctx.closePath(); };
    ctx.beginPath(); path(lineArea(w), true);
    if (w.out) ctx.rect(0, 0, W, H);
    ctx.fillStyle = 'rgb(90 162 255 / .2)'; ctx.fill('evenodd');
    const line = traced(w.points, w.closed, w.curve);
    for (const [paint, wide] of [['rgb(0 0 0 / .55)', 4], ['#fff', 2]]) { ctx.strokeStyle = paint; ctx.lineWidth = wide * px; ctx.beginPath(); path(line, w.closed); ctx.stroke(); }
    const soft = w.soft / 100 * 0.12 / size;
    if (soft) { ctx.setLineDash([4 * px, 6 * px]); ctx.lineWidth = px; for (const s of [-soft, soft]) { ctx.beginPath(); path(line.map(([a, b]) => [a, b + s]), w.closed); ctx.stroke(); } ctx.setLineDash([]); }
    w.points.forEach((p, i) => {
      const [a, b] = to(p), big = i === node;
      ctx.beginPath(); ctx.arc(a, b, (big ? 10 : 7) * px, 0, 2 * Math.PI);
      ctx.fillStyle = big ? '#5aa2ff' : '#fff'; ctx.fill(); ctx.lineWidth = 2 * px; ctx.strokeStyle = big ? '#fff' : '#5aa2ff'; ctx.stroke();
    });
  }
  /** Draws the edge of the window over the picture. */
  function outline(ctx) {
    const set = !box.hidden && masking() && color().window, w = set && windowAt(set, time()), { width: W, height: H } = ctx.canvas;
    if (stroke) { ctx.save(); ctx.lineWidth = W / 130; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#5aa2ff'; ctx.beginPath(); stroke.forEach(([a, b]) => ctx.lineTo(a * W, b * H)); ctx.stroke(); ctx.restore(); }
    if (!w || sketching) return;
    if (w.shape === 'line') { ctx.save(); outlineLine(ctx, set); ctx.restore(); return; }
    ctx.save();
    ctx.translate(w.x * W, w.y * H); ctx.rotate(w.turn * Math.PI / 180);
    for (const [paint, wide] of [['rgb(0 0 0 / .5)', 5], ['#5aa2ff', 2]]) {
      ctx.strokeStyle = paint; ctx.lineWidth = W / 400 * wide; ctx.beginPath();
      if (w.shape === 'round') ctx.ellipse(0, 0, w.w / 200 * W, w.h / 200 * H, 0, 0, 2 * Math.PI); else if (w.shape === 'box') ctx.rect(-w.w / 200 * W, -w.h / 200 * H, w.w / 100 * W, w.h / 100 * H); else { ctx.moveTo(-2 * W, 0); ctx.lineTo(2 * W, 0); ctx.moveTo(0, 0); ctx.lineTo(0, w.soft / 100 * H); }
      ctx.stroke();
    }
    ctx.restore();
  }

  $('#grade-new').onclick = () => {
    if (mode) { starting = true; node = -1; choose(null); control = 'window'; return show(); }
    const t = time(), s = addLayer(edit(), t < length() - 0.5 ? t : 0, t < length() - 0.5 ? length() - t : length()); choose(s); done();
  };
  $('#grade-drop').onclick = () => {
    const on = target();
    if (on?.lane === 'adjust') { choose(null); edit().adjust.splice(on.i, 1); done(); }
    else if (on && mode) { set(c => { delete c.window; delete c.part; delete c.ground; }); done(); } // made on the clip itself by an earlier version
  };
  const label = () => { $('#bare').textContent = plain ? 'Đang xem gốc' : 'Xem gốc'; $('#bare').ariaPressed = String(plain); };
  const see = on => { plain = on; bare(on); label(); show(); };
  $('#bare').onclick = () => see(!plain);
  $('#grade-reset').onclick = () => { if (!target()) return; set(c => { for (const k of Object.keys(c)) if (!mode || k !== 'window' && k !== 'part') delete c[k]; }); done(); };
  $('#grade-all').onclick = () => { const now = color(); for (const p of [...edit().main, ...edit().over]) if (!p.gap) p.color = structuredClone(now); done(); };

  /** Before and after: offered while the panel is open, and whenever the video has colours of its own. */
  function compare() {
    if (plain && box.hidden) { plain = false; label(); } // the colours were just put back
    $('#bare').hidden = box.hidden && !(document.documentElement.classList.contains('native') && edit() && grades(edit()).some(g => changes(g.color)));
  }
  const view = v => { box.dataset.view = v; box.scrollTop = 0; document.querySelectorAll('[data-grade]').forEach(x => { x.ariaPressed = String(x.dataset.grade === v); }); };
  /** `kind`: '' the adjustments of whole pictures, 'window' the masks, 'part' the person and the background. */
  const open = (on, kind = '') => {
    if (on) {
      mode = kind === 'part' ? ['person', 'back'].find(k => gradeTarget(edit(), k, sel(), time())) || 'part' : kind;
      starting = false;
      control = mode === 'window' ? 'window' : mode ? 'part' : ['window', 'part'].includes(control) ? 'bright' : control;
      if (mode) view('adjust');
      box.toggleAttribute('data-own', !!mode);
    }
    box.hidden = !on; $('#tools').hidden = on; aiming = sketching = false; node = -1; stroke = null; tell(''); if (plain) see(false); compare(); if (seen || watched && !on) { seen = false; watched = ''; preview(); } show(); redraw();
    if (!on && mode && sel()?.lane === 'adjust') choose(null); // the next panel starts from what is under the line
  };
  document.querySelectorAll('[data-grade]').forEach(b => { b.onclick = () => {
    view(b.dataset.grade); if (b.dataset.grade === 'pro') pro.show(); else if (watched || b.dataset.grade === 'ai' && seen) { watched = ''; seen = false; preview(); }
    if (b.dataset.grade === 'ai') assist.show();
    haptic('select'); redraw();
  }; });
  $('#grade-tool').onclick = () => open(box.hidden);
  $('#mask-tool').onclick = () => open(true, 'window');
  $('#part-tool').onclick = () => open(true, 'part');
  $('#grade-done').onclick = () => open(false);
  // the panel can also be put away by pulling its top down
  const bar = box.querySelector('.bar');
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const from = e.clientY;
    let far = 0;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = e => { far = Math.max(0, e.clientY - from); box.style.translate = `0 ${far}px`; };
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = bar.onpointerup = bar.onpointercancel = null; box.style.translate = ''; if (far > 70) { haptic(); open(false); } };
  });
  return { show, outline, compare, watching: () => watched, shown: () => seen ? color() : null, close: () => { if (!box.hidden) open(false); } };
}
