// The panel of colour adjustments, and the plan of colours the iPhone app paints with.
import { CONTROLS, HUES, STRAIGHT, CUBE, cube, tinted, changes, placed, bend, parseCube } from './color.js';
import { grades, addLayer, lanes } from './timeline.js';

const $ = s => document.querySelector(s), make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const ICONS = { // 24 by 24, stroked
  bright: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M5 19l1.500-1.500M17.500 6.500 19 5', contrast: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7a5 5 0 0 1 0 10z',
  satur: 'M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3M15.500 14a3.500 3.500 0 0 1-3.500 3.500', glare: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M9 8c0 5 3 7 7 6M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1',
  sharpen: 'M12 4 3 20h18z', clarity: 'M12 4 3 20h18zM12 4v16', curve: 'M4 4h16v16H4zM7 17c6 0 4-10 10-10', highlight: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M13 7a5 5 0 0 1 4 4',
  shadow: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M13 8h6M13 12h7M13 16h6', white: 'M3 5h18v14H3zM7 9v6h1M12 12v3M16 13v2', black: 'M3 5h18v14H3zM7 8v8M12 13v3M16 14v2',
  temp: 'M10 14V4h4v10a4.500 4.500 0 1 1-4 0M12 11v7', tint: 'M9 6a6 6 0 1 0 0 12A6 6 0 0 0 9 6M15 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M10 10h4M10 14h4',
  fade: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M4 9h16M3 13h18M5 17h14', vignette: 'M4 4h16v16H4zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10', grain: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9h.1M15 9h.1M12 12h.1M9 15h.1M15 15h.1'
};

/* ---------- imported tables, kept on this device for every project ---------- */
const stored = () => { try { return JSON.parse(localStorage.getItem('luts')) || {}; } catch { return {}; } };
const known = new Map();
function lutOf(name) {
  if (!name) return null;
  if (!known.has(name)) { const l = stored()[name]; if (!l) return null; known.set(name, { size: l.size, data: Uint8Array.from(atob(l.data), c => c.charCodeAt(0)) }); }
  return known.get(name);
}
function addLut(name, { size, data }) {
  let text = '';
  for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
  localStorage.setItem('luts', JSON.stringify({ ...stored(), [name]: { size, data: btoa(text) } }));
  known.delete(name);
}

/* ---------- the plan ---------- */
const made = new Map(); // tables by their settings: making one takes a moment
function tableOf(color) {
  const { sharpen, clarity, vignette, grain, ...rest } = color, key = JSON.stringify(rest);
  if (!made.has(key)) {
    const bytes = new Uint8Array(cube(rest, lutOf(rest.lut)).buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    if (made.size > 12) made.delete(made.keys().next().value);
    made.set(key, btoa(text));
  }
  return [key, made.get(key)];
}
/** { side, cubes: { key: base64 of floats }, spans: [{ start, end, cube?, sharpen?, clarity?, vignette?, grain? }] } */
export function gradePlan(edit) {
  const cubes = {}, spans = grades(edit).filter(g => changes(g.color)).map(({ start, end, color }) => {
    const span = { start, end, ...placed(color) };
    if (tinted(color) && (!color.lut || lutOf(color.lut) || tinted({ ...color, lut: undefined }))) { const [key, table] = tableOf(color); cubes[key] = table; span.cube = key; }
    return span;
  });
  return { side: CUBE, cubes, spans };
}

/* ---------- the panel ---------- */
/**
 * `edit()`, `time()`, `sel()` (the chosen piece), `length()`; `preview()` shows the edit as it is now; `commit()` keeps it;
 * `choose(sel)` chooses on the strip; `fail(text)`.
 */
export function makeGrade({ edit, time, sel, length, preview, commit, choose, fail }) {
  const box = $('#grade'), dial = $('#grade-value'), name = $('#grade-name'), extra = $('#grade-extra'), rail = $('#grade-controls');
  let control = 'bright', hue = 0, channel = 'all', waiting = 0;

  /** The piece being adjusted: the chosen clip or layer, else the top layer under the line; null before the first change. */
  function target() {
    const s = sel();
    if (s && ['main', 'over', 'adjust'].includes(s.lane)) return { ...s, p: edit()[s.lane][s.i] };
    const t = time(), found = lanes(edit()).adjust.filter(l => t >= l.at - 0.001 && t < l.at + l.to).sort((a, b) => b.row - a.row)[0];
    return found ? { lane: 'adjust', i: edit().adjust.indexOf(found), p: found } : null;
  }
  const color = () => target()?.p.color || {};
  /** Changes the colours; a copy is written each time, as the halves of a cut piece share theirs. */
  function set(fn) {
    let on = target();
    if (!on) on = { ...addLayer(edit(), 0, length()), p: edit().adjust.at(-1) };
    const next = structuredClone(on.p.color || {});
    fn(next);
    on.p.color = next;
    waiting ||= setTimeout(() => { waiting = 0; preview(); }, 60);
  }
  const done = () => { clearTimeout(waiting); waiting = 0; commit(); show(); };

  function slider(label, value, min, max, put) {
    const row = make('label'), input = make('input'), out = make('output', '', value);
    Object.assign(input, { type: 'range', min, max, step: 1, value });
    input.oninput = () => { out.textContent = input.value; set(c => put(c, +input.value)); };
    input.onchange = done;
    row.append(make('span', '', label), input, out);
    return row;
  }
  function chips(list, chosen, pick) {
    const row = make('div', 'chips');
    list.forEach(([key, text, paint]) => {
      const b = make('button', '', text);
      if (paint) { b.style.background = paint; b.classList.add('dot'); b.ariaLabel = paint; }
      b.ariaPressed = String(key === chosen);
      b.onclick = () => { pick(key); show(); };
      row.append(b);
    });
    return row;
  }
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

  function show() {
    if (box.hidden) return;
    const on = target(), now = color(), list = Object.keys(stored()), info = CONTROLS.find(c => c[0] === control);
    $('#grade-title').textContent = !on ? 'Chỉnh màu · lớp mới' : on.lane === 'adjust' ? `Lớp chỉnh màu ${on.p.row + 1}` : 'Chỉnh màu đoạn đang chọn';
    $('#grade-all').hidden = !on || on.lane === 'adjust';
    name.textContent = info[1];
    const select = $('#lut');
    select.replaceChildren(new Option('Không dùng LUT', ''), ...list.map(n => new Option(n, n)));
    select.value = list.includes(now.lut) ? now.lut : '';
    $('#lut-strength').replaceChildren(...(now.lut ? [slider('Độ mạnh LUT', now.strength ?? 100, 0, 100, (c, v) => { c.strength = v; })] : []));
    dial.replaceChildren(...(info[2] === undefined ? [] : [slider(info[1], now[control] || 0, info[2], info[3], (c, v) => { c[control] = v; })]));
    extra.replaceChildren();
    if (control === 'hsl') {
      extra.append(chips(HUES.map(([paint], i) => [i, '', paint]), hue, i => { hue = i; }),
        ...['Màu sắc', 'Bão hoà', 'Độ sáng'].map((label, k) => slider(label, now.hsl?.[hue]?.[k] || 0, -100, 100, (c, v) => { c.hsl ??= []; c.hsl[hue] = [0, 1, 2].map(n => n === k ? v : c.hsl[hue]?.[n] || 0); })));
    }
    if (control === 'curve') extra.append(chips([['all', 'Tổng'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']], channel, k => { channel = k; }), graph());
    rail.querySelectorAll('button').forEach(b => {
      const k = b.dataset.control, set = k === 'hsl' ? now.hsl?.some(h => h?.some(Boolean)) : k === 'curve' ? Object.values(now.curve || {}).some(c => c.some((v, i) => v !== STRAIGHT[i])) : !!now[k];
      b.ariaPressed = String(k === control); b.classList.toggle('set', set);
    });
  }

  rail.append(...CONTROLS.map(([key, text]) => {
    const b = make('button');
    b.dataset.control = key;
    b.innerHTML = key === 'hsl' ? '<b>HSL</b>' : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[key]}"/></svg>`;
    b.append(make('span', '', text));
    b.onclick = () => { control = key; show(); };
    return b;
  }));
  $('#lut').onchange = e => { set(c => { if (e.target.value) c.lut = e.target.value; else { delete c.lut; delete c.strength; } }); done(); };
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
  $('#grade-new').onclick = () => { const t = time(), s = addLayer(edit(), t < length() - 0.5 ? t : 0, t < length() - 0.5 ? length() - t : length()); choose(s); done(); };
  $('#grade-reset').onclick = () => { if (!target()) return; set(c => { for (const k of Object.keys(c)) delete c[k]; }); done(); };
  $('#grade-all').onclick = () => { const now = color(); for (const p of [...edit().main, ...edit().over]) if (!p.gap) p.color = structuredClone(now); done(); };

  const open = on => { box.hidden = !on; $('#tools').hidden = on; show(); };
  $('#grade-tool').onclick = () => open(box.hidden);
  $('#grade-done').onclick = () => open(false);
  return { show, close: () => { if (!box.hidden) open(false); } };
}
