// The Pro tab of the colour panel: the dials of engine.js, kept in `color.pro` and `color.space`, and the scopes.
import { LIGHT, BALANCE, COLOURS, WHEELS, ZONE, CURVES, SPACES, TONES, monotone } from './engine.js';
import { HUES, limited } from './color.js';
import { draw as drawScope, KINDS } from './scopes.js';

const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const GROUPS = [['light', 'Ánh sáng'], ['colour', 'Màu'], ['wheels', 'Bánh xe'], ['curves', 'Đường cong'], ['space', 'Hệ màu'], ['quiet', 'Khử nhiễu'], ['scope', 'Biểu đồ']];
const TOLD = { '': 'Giữ cách hiện màu của app.', none: 'Không nén vùng sáng: chỗ quá sáng sẽ cháy.', film: 'Đường cong kiểu phim của app, giống Delog.', aces: 'ACES 2.0 SDR 100 nit, tính theo bộ tham chiếu OpenColorIO.', agx: 'Vùng sáng nhạt dần rất êm, màu dịu.', hable: 'Đường cong Hable (Uncharted 2).', reinhard: 'Nén theo độ sáng, giữ sắc màu.' };

/** `color()`, `set(fn)`, `done()`, `slider`, `chips`: those of the panel; `scope(before)`: the picture on show as a canvas, or null; `watch(kind)` lays a warning over the picture ('' takes it away) and says which is on. */
export function makePro(root, { color, set, done, slider, chips, scope, watch }) {
  let group = 'light', wheel = 'lift', channel = 'all', hue = 0, kind = KINDS[0][0], before = false, asked = 0;
  const pro = () => color().pro || {};
  /** Changes a dial; one at rest is not kept. */
  const put = (k, v) => c => { c.pro = { ...c.pro, [k]: v }; if (v === 0 || v === undefined) delete c.pro[k]; if (!Object.keys(c.pro).length) delete c.pro; };
  const dials = list => list.map(([k, name, min, max, step]) => slider(name, pro()[k] || 0, min, max, (c, v) => put(k, v)(c), step));

  /** One row that scrolls sideways. */
  const row = el => { el.classList.add('groups'); return el; };

  function wheelPad() {
    const c = make('canvas'), size = 220, r = size / 2 - 12, ctx = c.getContext('2d'), now = () => pro().wheels?.[wheel] || [0, 0, 0, 0];
    c.width = c.height = size; c.ariaLabel = 'Bánh xe màu';
    function paint() {
      ctx.clearRect(0, 0, size, size);
      const ring = ctx.createConicGradient(0, size / 2, size / 2);
      for (let i = 0; i <= 6; i++) ring.addColorStop(i / 6, `hsl(${i * 60} 70% 55%)`);
      ctx.strokeStyle = ring; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(size / 2, size / 2, r, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(size / 2 - r, size / 2); ctx.lineTo(size / 2 + r, size / 2); ctx.moveTo(size / 2, size / 2 - r); ctx.lineTo(size / 2, size / 2 + r); ctx.stroke();
      const [x, y] = now();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(size / 2 + x * r, size / 2 + y * r, 8, 0, 7); ctx.fill();
    }
    const turn = (i, v) => set(c => { const all = { ...c.pro?.wheels }, w = [...now()]; if (i === 'at') [w[0], w[1]] = v; else w[i] = v; if (w.some(Boolean)) all[wheel] = w; else delete all[wheel]; put('wheels', Object.keys(all).length ? all : undefined)(c); });
    c.onpointerdown = e => {
      const box = c.getBoundingClientRect(), from = [e.clientX, e.clientY], [x0, y0] = now(), k = box.width * r / size;
      c.setPointerCapture(e.pointerId);
      c.onpointermove = e => { let x = x0 + (e.clientX - from[0]) / k / 2, y = y0 + (e.clientY - from[1]) / k / 2; const far = Math.hypot(x, y); if (far > 1) { x /= far; y /= far; } if (far < 0.03) x = y = 0; turn('at', [x, y]); paint(); }; // half as fast as the finger, for fine work
      c.onpointerup = c.onpointercancel = () => { c.onpointermove = c.onpointerup = c.onpointercancel = null; done(); };
    };
    c.ondblclick = () => { turn('at', [0, 0]); done(); };
    paint();
    const [, , l = 0, s = 0] = now(), zone = { ...ZONE, ...pro().zone }, zoned = (k, name, min, max) => slider(name, zone[k], min, max, (c, v) => put('zone', { ...c.pro?.zone, [k]: v })(c), 0.1);
    return [c, slider('Độ sáng', Math.round(l * 100), -100, 100, (c, v) => turn(2, v / 100)), ...(['dark', 'mid', 'bright', 'whole'].includes(wheel) ? [slider('Bão hoà', Math.round(s * 100), -100, 100, (c, v) => turn(3, v / 100))] : []),
      ...(['dark', 'mid', 'bright'].includes(wheel) ? [zoned('from', 'Ranh giới tối – giữa (stop)', -6, 0), zoned('to', 'Ranh giới giữa – sáng (stop)', 0.1, 4), zoned('soft', 'Độ mềm ranh giới', 0.2, 4)] : [])];
  }

  /** Free points: a tap adds one, a drag moves it, one dragged out of the field is gone. */
  function curvePad() {
    const flat = channel === 'ls' || channel === 'ss', rest = flat ? [[0, 0.5], [1, 0.5]] : [[0, 0], [1, 1]], now = () => pro().curves?.[channel] || rest;
    const c = make('canvas'), size = 260, pad = 14, ctx = c.getContext('2d'), x = v => pad + v * (size - 2 * pad), y = v => size - x(v), ink = { r: '#ff6b6b', g: '#4ade80', b: '#60a5fa', y: '#ffe08a' }[channel] || '#fff';
    c.width = c.height = size; c.ariaLabel = 'Đường cong màu';
    function paint() {
      ctx.clearRect(0, 0, size, size); ctx.strokeStyle = '#444'; ctx.lineWidth = 1; ctx.beginPath();
      for (const v of [0, 0.25, 0.5, 0.75, 1]) { ctx.moveTo(x(v), y(0)); ctx.lineTo(x(v), y(1)); ctx.moveTo(x(0), y(v)); ctx.lineTo(x(1), y(v)); }
      ctx.stroke();
      const f = monotone(now()); ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 100; i++) ctx.lineTo(x(i / 100), y(f(i / 100)));
      ctx.stroke(); for (const [a, b] of now()) { ctx.beginPath(); ctx.arc(x(a), y(b), 6, 0, 7); ctx.fill(); }
    }
    const keep = points => { set(c => { const all = { ...c.pro?.curves }, same = points.length === 2 && points.every((p, i) => Math.abs(p[0] - rest[i][0]) + Math.abs(p[1] - rest[i][1]) < 1e-6); if (same) delete all[channel]; else all[channel] = points; put('curves', Object.keys(all).length ? all : undefined)(c); }); paint(); };
    c.onpointerdown = e => {
      const box = c.getBoundingClientRect(), at = e => [((e.clientX - box.left) / box.width * size - pad) / (size - 2 * pad), 1 - ((e.clientY - box.top) / box.height * size - pad) / (size - 2 * pad)], hold = v => Math.max(0, Math.min(1, v)), [a, b] = at(e);
      let points = now().map(p => [...p]), i = points.findIndex(p => Math.hypot(p[0] - a, p[1] - b) < 0.09);
      if (i < 0) { i = points.findIndex(p => p[0] > a); if (i < 1) i = a <= points[0][0] ? 0 : points.length; points.splice(i, 0, [hold(a), hold(b)]); keep(points); }
      const base = points.toSpliced(i, 1), inner = i > 0 && i < points.length - 1;
      c.setPointerCapture(e.pointerId);
      c.onpointermove = e => { const [a, b] = at(e); if (inner && (b < -0.12 || b > 1.12)) return keep(base); const lo = (base[i - 1]?.[0] ?? -0.02) + 0.02, hi = (base[i]?.[0] ?? 1.02) - 0.02; keep(base.toSpliced(i, 0, [Math.max(lo, Math.min(hi, hold(a))), hold(b)])); };
      c.onpointerup = c.onpointercancel = () => { c.onpointermove = c.onpointerup = c.onpointercancel = null; done(); };
    };
    paint();
    const again = make('button', '', 'Đặt lại đường này'); again.onclick = () => { keep(rest); done(); };
    return [c, make('p', 'hint', flat ? 'Giữa là không đổi, lên trên là đậm màu hơn.' : 'Trục theo ACEScct. Chạm để thêm điểm, kéo điểm ra ngoài khung để xoá.'), again];
  }

  async function paintScope(c, note) {
    const mine = ++asked, from = await scope(before).catch(() => null);
    if (mine !== asked || !c.isConnected) return;
    note.hidden = !!from; if (from) drawScope(c, from, kind);
  }
  /** Keeps the scope with the picture on show for as long as it is open. */
  function keepScope(c, note) { setTimeout(async () => { await paintScope(c, note); if (c.isConnected && c.offsetParent) keepScope(c, note); }, 400); }

  const BUILD = {
    light: () => [...dials(LIGHT), ...dials(BALANCE)],
    colour: () => [...dials(COLOURS), chips(HUES.map(([paint], i) => [i, '', paint]), hue, i => { hue = i; }), ...['Lệch màu', 'Bão hoà', 'Độ sáng'].map((name, k) => slider(name, pro().bands?.[hue]?.[k] || 0, -100, 100, (c, v) => {
      const all = HUES.map((_, i) => [0, 1, 2].map(n => i === hue && n === k ? v : c.pro?.bands?.[i]?.[n] || 0)); put('bands', all.flat().some(Boolean) ? all : undefined)(c); }))],
    wheels: () => [row(chips(WHEELS, wheel, k => { wheel = k; })), ...wheelPad()],
    curves: () => [row(chips(CURVES, channel, k => { channel = k; })), ...curvePad()],
    space: () => { const s = color().space || {}, pick = (k, v) => { set(c => { c.space = { ...c.space, [k]: v }; if (!v) delete c.space[k]; if (!Object.keys(c.space).length) delete c.space; }); done(); };
      return [make('b', '', 'Video quay bằng'), chips(SPACES, s.in || '', v => pick('in', v)), make('b', '', 'Nén sáng (tone mapping)'), chips(TONES, s.tone || '', v => pick('tone', v)), make('p', 'hint', TOLD[s.tone || ''] + (s.in || s.tone ? ' Áp dụng cho cả khung hình.' : ''))]; },
    quiet: () => [...dials([['nl', 'Nhiễu sáng', 0, 100, 1], ['nc', 'Nhiễu màu', 0, 100, 1]]), make('p', 'hint', 'Chạy trước mọi bước chỉnh màu. Chỉ kéo vừa đủ để không mất chi tiết.')],
    scope: () => { const c = make('canvas', 'scope'), note = make('p', 'hint scope-note', 'Biểu đồ đọc khung hình trong app iPhone.'); note.hidden = true; keepScope(c, note);
      return [chips(KINDS, kind, k => { kind = k; }), chips([[false, 'Sau chỉnh'], [true, 'Trước chỉnh']], before, v => { before = v; }, true), c, note,
        chips([['', 'Tắt cảnh báo'], ['clip', 'Cháy / bệt'], ['heat', 'Màu giả']], watch(), k => { watch(k); }, true), make('p', 'hint', 'Cảnh báo chỉ hiện khi xem trước, không vào video xuất.')]; }
  };
  /** Draws the tab as the colours are now. */
  function show() {
    const own = limited(color()); // how the file is read and shown belongs to the whole picture
    if (own && group === 'space') group = 'light';
    root.replaceChildren(row(chips(GROUPS.filter(([k]) => !own || k !== 'space'), group, k => { group = k; })), ...BUILD[group]());
    for (const r of root.querySelectorAll('.groups')) { const b = r.querySelector('[aria-pressed=true]'); if (b) r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; }
  }
  return { show };
}
