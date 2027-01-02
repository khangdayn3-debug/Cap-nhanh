// Colour adjustments, like those of CapCut. Everything that changes a pixel by its colour alone is put into one table of
// colours (a 3D LUT), so the phone applies all of it in one step; what looks at neighbours or at the place is told apart.
export const CUBE = 33; // points per side of the table

// [key, name, least, most]; those without numbers open their own dials. `part`, `window` and `key` say where the others apply;
// `log`: { mode, ev, warm, green, bite } is how a log recording is developed, once `mode` is 'on'; until then it stays as it was filmed, `ground` the colour that takes the place of the background
export const CONTROLS = [
  ['bright', 'Độ sáng', -100, 100], ['contrast', 'Tương phản', -100, 100], ['satur', 'Độ bão hoà', -100, 100], ['vibrance', 'Độ tươi màu', -100, 100],
  ['log', 'Delog'],
  ['glow', 'Glow', 0, 100], ['halation', 'Halation', 0, 100], ['mist', 'Sương mịn', 0, 100], ['skin', 'Mịn da', 0, 100], ['blur', 'Làm nhoè', 0, 100],
  ['part', 'Người / nền'], ['window', 'Mask'], ['key', 'Hút màu'], ['glare', 'Độ chói', -100, 100],
  ['sharpen', 'Làm sắc nét', 0, 100], ['clarity', 'Độ rõ nét', 0, 100], ['hsl', 'HSL'], ['curve', 'Đồ thị'], ['highlight', 'Điểm nhấn', -100, 100],
  ['shadow', 'Vùng tối', -100, 100], ['white', 'Vùng sáng nhất', -100, 100], ['black', 'Vùng tối nhất', -100, 100], ['temp', 'Nhiệt độ màu', -100, 100],
  ['tint', 'Tông màu', -100, 100], ['fade', 'Làm mờ', 0, 100], ['vignette', 'Viền mờ dần', 0, 100], ['grain', 'Hạt', 0, 100],
  ['fringe', 'Tách màu viền', 0, 100]
];
export const PLACED = ['sharpen', 'clarity', 'vignette', 'grain', 'glow', 'halation', 'mist', 'skin', 'blur', 'fringe']; // not in the table
export const GLOW = { size: 40, from: 55 }; // how far it spreads and which light glows, unless told
export const WINDOW = { shape: 'round', x: 0.5, y: 0.4, w: 60, h: 40, turn: 0, soft: 40 }; // centre in parts of the frame, the rest in percent and degrees
export const HUES = [['#ff4438', 0], ['#ff9f1a', 30], ['#ffe234', 60], ['#3ed657', 120], ['#2fd9d0', 180], ['#3b82f6', 225], ['#9b5cf6', 270], ['#f254c8', 315]];
export const STRAIGHT = [0, 0.25, 0.5, 0.75, 1];

const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const bent = c => c?.some((v, i) => v !== STRAIGHT[i]);
const curved = c => c && Object.values(c).some(bent);
const hued = h => h?.some(x => x?.some(Boolean));
/** Whether the table of colours changes anything. */
export const tinted = a => !!(a.lut && (a.strength ?? 100) || hued(a.hsl) || curved(a.curve) || CONTROLS.some(([k, , min]) => min !== undefined && !PLACED.includes(k) && a[k]));
export const changes = a => !!a && (tinted(a) || PLACED.some(k => a[k]) || a.ground || logged(a) || [a.pro, a.space].some(o => o && Object.keys(o).length > 0));
export const logged = a => a?.log?.mode === 'on';
/** The effects that are not in the table, 0 to 1. */
export const placed = a => ({ ...Object.fromEntries(PLACED.filter(k => a[k]).map(k => [k, a[k] / 100])),
  ...(a.grain && a.grainSize && { grainSize: a.grainSize / 100 }),
  ...(a.glow && { glowSize: (a.glowSize ?? GLOW.size) / 100, glowFrom: (a.glowFrom ?? GLOW.from) / 100, ...(a.glowHue !== undefined && { glowTint: fromHsl(HUES[a.glowHue][1], 1, 0.6) }) }) });
/** What the table is made of. */
export const inTable = a => Object.fromEntries(Object.entries(a).filter(([k]) => ['lut', 'strength', 'hsl', 'curve'].includes(k) || CONTROLS.some(([c, , min]) => c === k && min !== undefined) && !PLACED.includes(k)));
export const limited = a => !!(a?.part || a?.window || a?.key);

/* A window drawn with the finger: { shape: 'line', x, y, points: [[dx, dy]] around (x, y) in parts of the frame, closed, curve }.
   An open line takes everything below it (right of an upright one); one that ends where it began takes what is inside. */
const apart = ([ax, ay], [bx, by], tall) => Math.hypot(bx - ax, (by - ay) * tall);
/** From p to the nearest point of the stretch a–b, in parts of the frame's width. `tall`: its height over its width. */
export function offLine(p, a, b, tall) {
  const dx = b[0] - a[0], dy = (b[1] - a[1]) * tall, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * tall * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(a[0] + dx * t - p[0], (a[1] - p[1]) * tall + dy * t);
}
/** A stroke thinned to the few points that give it its shape: at least three, so that even a straight one can be bent. */
export function thin(stroke, tall, most = 10) {
  const keep = (from, to, slack) => {
    let far = 0, at = 0;
    for (let i = from + 1; i < to; i++) { const d = offLine(stroke[i], stroke[from], stroke[to], tall); if (d > far) { far = d; at = i; } }
    return far > slack ? [...keep(from, at, slack), stroke[at], ...keep(at, to, slack)] : [];
  };
  let out, slack = 0.012;
  do { out = [stroke[0], ...keep(0, stroke.length - 1, slack), stroke.at(-1)]; slack *= 1.4; } while (out.length > most);
  if (out.length === 2) out.splice(1, 0, [(out[0][0] + out[1][0]) / 2, (out[0][1] + out[1][1]) / 2]);
  return out;
}
/** The window a stroke of the finger makes, or null when it is too short to mean one. */
export function drawn(stroke, tall) {
  const long = stroke.slice(1).reduce((sum, p, i) => sum + apart(stroke[i], p, tall), 0);
  if (long < 0.12) return null;
  const closed = long > 0.4 && apart(stroke[0], stroke.at(-1), tall) < Math.min(0.14, long / 5);
  let points = thin(stroke, tall);
  if (closed && points.length > 3 && apart(points[0], points.at(-1), tall) < 0.14) points = points.slice(0, -1);
  const mid = k => (Math.min(...points.map(p => p[k])) + Math.max(...points.map(p => p[k]))) / 2, x = mid(0), y = mid(1);
  return { x, y, closed, points: points.map(p => [p[0] - x, p[1] - y]) };
}
/** The line through the points, `steps` to each stretch; a curve passes through all of them (Catmull-Rom). */
export function traced(points, closed, curve, steps = 12) {
  const n = points.length, at = i => points[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))], out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < steps; k++) {
    const t = k / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map(j => curve ? b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * b[j] - a[j] - 3 * c[j] + d[j]))) : b[j] + (c[j] - b[j]) * t));
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}
/** The outline of the chosen side, around the centre of the window: what Swift fills, and what the preview tints. */
export function lineArea({ points, closed, curve }) {
  const line = traced(points, closed, curve);
  if (closed) return line;
  const a = points[0], b = points.at(-1), far = 4, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long;
  let nx = -uy, ny = ux; // across the line: downwards, or to the right when it stands upright
  if (Math.abs(ny) > 0.3 ? ny < 0 : nx < 0) { nx = -nx; ny = -ny; }
  const go = (p, x, y) => [p[0] + x * far, p[1] + y * far], from = go(a, -ux, -uy), to = go(b, ux, uy); // the ends run on, past the frame
  return [from, ...line, to, go(to, nx, ny), go(from, nx, ny)];
}

/** The four corners of a rectangle around its centre, in parts of the frame; turned as on a screen of 9 by 16. */
export function boxArea({ w, h, turn = 0 }) {
  const tall = 16 / 9, a = turn * Math.PI / 180, x = w / 200, y = h / 200 * tall;
  return [[-x, -y], [x, -y], [x, y], [-x, y]].map(([p, q]) => [p * Math.cos(a) - q * Math.sin(a), (p * Math.sin(a) + q * Math.cos(a)) / tall]);
}
/** The window at t: one that follows something ({ path: { start, step, at, points: [[x, y, size]] } }) goes where that goes; dragged since then, it keeps the distance. */
export function windowAt(w, t) {
  const p = w.path;
  if (!p?.points.length) return w;
  const k = Math.max(0, Math.min(p.points.length - 1, (t - p.start) / p.step)), i = Math.floor(k), a = p.points[i], b = p.points[i + 1] || a, [x, y, size] = a.map((v, n) => v + (b[n] - v) * (k - i));
  return { ...w, x: x + w.x - p.at[0], y: y + w.y - p.at[1], w: w.w * size, h: w.h * size };
}

const fades = (x, from, to) => { const t = clamp((x - from) / (to - from)); return 1 - t * t * (3 - 2 * t); }; // 1 before `from`, 0 after `to`
/** How much a colour is like the one that was picked, 0 to 1. Its tint counts far more than its light, so that folds and shadows belong to it. */
export function match([r, g, b], { rgb, wide = 30, soft = 40, light }) {
  if (light) { const y = luma(r, g, b), edge = 0.01 + soft / 100 * 0.3; return (light[0] <= 0 ? 1 : 1 - fades(y, light[0] / 100 - edge, light[0] / 100)) * (light[1] >= 100 ? 1 : fades(y, light[1] / 100, light[1] / 100 + edge)); } // by its light alone, whatever its colour
  const place = (r, g, b) => { const y = luma(r, g, b); return [(r - y) / (y + 0.1), (b - y) / (y + 0.1), y]; };
  const p = place(r, g, b), q = place(...rgb), far = Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] - q[2]) * 0.3), near = 0.03 + wide / 100 * (0.3 + 0.9 * Math.min(1, Math.hypot(q[0], q[1]) * 1.5)); // greys lie closer together than bright colours
  return fades(far, near, near * (1.05 + soft / 100));
}
/** Whether a colour can be that of skin, 0 to 1: people of every tone lie close together once the light is left out. */
export function skin([r, g, b]) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return fades(Math.hypot(((b - y) * 0.564 + 0.1) / 0.1, ((r - y) * 0.713 - 0.1) / 0.08), 0.8, 1.4) * (1 - fades(y, 0.08, 0.2));
}

/** A smooth curve through points evenly spread from 0 to 1, that never overshoots between two of them. */
export function bend(points, x) {
  if (!points) return x;
  const last = points.length - 2, i = Math.min(last, Math.max(0, Math.floor(x * (last + 1)))), t = x * (last + 1) - i, d = k => points[k + 1] - points[k];
  const slope = k => { const a = d(Math.max(0, k - 1)), b = d(Math.min(last, k)); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const p = points[i], q = points[i + 1], m = slope(i), n = slope(i + 1);
  return clamp((2 * t ** 3 - 3 * t * t + 1) * p + (t ** 3 - 2 * t * t + t) * m + (-2 * t ** 3 + 3 * t * t) * q + (t ** 3 - t * t) * n);
}

function toHsl(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h, s, l) {
  const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
/** Each of the eight colours moves what is near it on the colour wheel, shared with its neighbour. */
function hslShift(r, g, b, hsl) {
  const [h, s, l] = toHsl(r, g, b);
  if (!s) return [r, g, b];
  let i = HUES.findLastIndex(([, at]) => h >= at), j = (i + 1) % HUES.length;
  const span = (HUES[j][1] - HUES[i][1] + 360) % 360, w = (h - HUES[i][1]) / span, of = k => (hsl[i]?.[k] || 0) * (1 - w) + (hsl[j]?.[k] || 0) * w;
  return fromHsl((h + of(0) * 0.3 + 360) % 360, clamp(s * (1 + of(1) / (of(1) > 0 ? 200 : 100))), clamp(l + of(2) / 100 * 0.25 * Math.min(1, s * 2)));
}

/* How far each dial goes was measured on CapCut: a chart of 192 colours filmed while its sliders were pulled.
   Its sliders read -50 to 50 and ours show the same; kept is twice that, as before, so 100 here is its 50. */
const ENDS = { // what the curve of a dial is when pulled all the way, in tenths of the way from black to white; in between it is mixed with the straight line
  highlight: [[0, 0.095, 0.173, 0.25, 0.321, 0.388, 0.463, 0.538, 0.631, 0.751, 1], [0, 0.109, 0.231, 0.36, 0.493, 0.619, 0.741, 0.838, 0.924, 0.978, 1]],
  shadow: [[0, 0.012, 0.075, 0.159, 0.263, 0.379, 0.512, 0.637, 0.77, 0.89, 1], [0, 0.25, 0.368, 0.461, 0.539, 0.61, 0.679, 0.747, 0.822, 0.907, 1]]
};
const GLARE = [0, 0.236, 0.408, 0.542, 0.651, 0.73, 0.803, 0.864, 0.914, 0.987, 1], PIVOT = 0.434; // the light of a point, not its channels, decides how much all three are lifted
const WARM = [[0.269, 0.474, 0.067], [-0.022, -0.164, 0.018], [-0.036, -0.12, -1.244]], COOL = [[-0.083, -0.115, -0.021], [0.005, 0.015, -0.007], [0.009, 0.031, 0.383]]; // logarithms of matrices: half the light of a candle is not half the matrix
const ROSE = [[1.046, 0.094, -0.003], [-0.005, 0.955, -0.004], [0.003, 0.007, 1.1]], GREEN = [[0.961, -0.094, 0], [0.004, 1.043, 0.002], [-0.003, -0.014, 0.909]];
const times = (m, [r, g, b]) => m.map(row => row[0] * r + row[1] * g + row[2] * b);
let warmed = {}; // the last one made: a table asks for the same one at each of its points
/** The matrix of the temperature dial at k, -1 to 1: e to the power of a part of WARM or COOL. */
function warmth(k) {
  if (warmed.k === k) return warmed.m;
  const far = Math.abs(k), late = k > 0 ? 0.8 : 0.5, w = far * (1 - late) / (1 - late * far); // slow at first, as kelvins are
  const columns = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(c => { let sum = c; for (let n = 1; n < 13; n++) { c = times(k > 0 ? WARM : COOL, c).map(x => x * w / n); sum = sum.map((x, i) => x + c[i]); } return sum; });
  warmed = { k, m: [0, 1, 2].map(i => columns.map(c => c[i])) };
  return warmed.m;
}
/** One colour, 0 to 1, after all adjustments of `a`. `lut`: { size, data } of an imported table. */
export function colour([r, g, b], a, lut) {
  const v = k => (a[k] || 0) / 100;
  const all = fn => { r = Math.max(0, fn(r, 0)); g = Math.max(0, fn(g, 1)); b = Math.max(0, fn(b, 2)); }; // light above white is kept to the end: a later step may bring it back
  if (a.bright) { const k = v('bright'), power = k > 0 ? 1 + 1.5 * k + 0.55 * k ** 6 : 1 / (1 - 2.6 * k); all(x => 1 - Math.max(0, 1 - x * (1 + Math.min(0, k) * 0.0125)) ** power); }
  if (a.glare) {
    const k = v('glare'), y = Math.max(0.001, clamp(0.298 * r + 0.583 * g + 0.131 * b)), lift = bend(GLARE, y) / y, top = 0.958 + 0.042 * clamp(Math.min(r, g, b)) ** 2;
    all(x => k > 0 ? x + (0.01 + 0.99 * Math.min(x * lift, top) - x) * k : x * (1 + k * 0.5));
  }
  if (a.temp) { const to = times(warmth(v('temp')), [r, g, b]); all((_, i) => to[i]); }
  if (a.tint) { const k = v('tint'), to = times(k > 0 ? ROSE : GREEN, [r, g, b]); all((x, i) => x + (to[i] - x) * Math.abs(k)); }
  if (a.contrast) { const k = v('contrast'), power = 1 + 0.7 * k + 1.45 * Math.max(0, k) ** 3.5; all(x => k <= 0 ? PIVOT + (x - PIVOT) * (1 + k * 0.6) : x < PIVOT ? PIVOT * (x / PIVOT) ** power : 1 - (1 - PIVOT) * (Math.max(0, 1 - x) / (1 - PIVOT)) ** power); } // steepest in the middle, never turning back
  for (const dial of ['highlight', 'shadow']) if (a[dial]) { const k = v(dial), end = ENDS[dial][+(k > 0)]; all(x => x + (bend(end, clamp(x)) - clamp(x)) * Math.abs(k)); }
  if (a.white) { const k = v('white') / 2; all(x => k > 0 ? x / (1 - k) : x * (1 + k)); } // the points that become white and black, or what those become
  if (a.black) { const k = v('black') / 2; all(x => k > 0 ? 1 - (1 - x) * (1 - k) : 1 - (1 - x) / (1 + k)); }
  if (curved(a.curve)) all((x, i) => bend(a.curve['rgb'[i]], bend(a.curve.all, x)));
  if (a.satur) { const y = luma(r, g, b), k = 1 + v('satur'); all(x => y + (x - y) * k); }
  if (a.vibrance) { const y = luma(r, g, b), k = 1 + v('vibrance') * clamp(1 - Math.max(r, g, b) + Math.min(r, g, b)) ** 1.5 * (v('vibrance') > 0 ? 1.2 - 0.7 * skin([r, g, b]) : 1); all(x => y + (x - y) * k); } // pale colours first, skin least
  if (hued(a.hsl)) [r, g, b] = hslShift(clamp(r), clamp(g), clamp(b), a.hsl);
  if (a.fade) { const k = v('fade'); all(x => x * (1 - 0.25 * k) + 0.16 * k); }
  all(clamp); // cut off at white as CapCut does: strong colours stay strong instead of turning paler
  if (lut) { const k = (a.strength ?? 100) / 100, to = lookUp(lut, r, g, b); all((x, i) => x + (to[i] - x) * k); }
  return [r, g, b];
}

/** The table as the iPhone wants it: RGBA floats, red changing fastest. */
export const cube = (a, lut, n) => tableFor(rgb => colour(rgb, a, lut), n);
/** The same for any rule: rgb => rgb. */
export function tableFor(rule, n = CUBE) {
  const out = new Float32Array(n * n * n * 4);
  let at = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    out.set(rule([r / (n - 1), g / (n - 1), b / (n - 1)]), at);
    out[at + 3] = 1;
    at += 4;
  }
  return out;
}

/** Between the eight entries around a colour. */
function lookUp({ size, data }, r, g, b) {
  const top = data instanceof Uint16Array ? 65535 : 255; // tables kept by earlier versions have bytes
  const at = [r, g, b].map(x => clamp(x) * (size - 1)), lo = at.map(x => Math.min(size - 2, Math.floor(x))), out = [0, 0, 0];
  for (let c = 0; c < 8; c++) {
    const p = lo.map((v, k) => v + (c >> k & 1)), w = at.reduce((w, x, k) => w * (c >> k & 1 ? x - lo[k] : 1 - x + lo[k]), 1), i = (p[0] + size * (p[1] + size * p[2])) * 3;
    for (let k = 0; k < 3; k++) out[k] += data[i + k] / top * w;
  }
  return out;
}

/** Reads a .cube file (3D). Returns { size, data } with 16 bits a value, at most 33 points per side. */
export function parseCube(text) {
  let size = 0, line1 = 0, min = [0, 0, 0], max = [1, 1, 1];
  const values = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'LUT_3D_SIZE') size = +parts[1];
    else if (parts[0] === 'LUT_1D_SIZE') line1 = +parts[1];
    else if (parts[0] === 'DOMAIN_MIN') min = parts.slice(1, 4).map(Number);
    else if (parts[0] === 'DOMAIN_MAX') max = parts.slice(1, 4).map(Number);
    else if (parts.length === 3 && !isNaN(parts[0])) values.push(...parts.map(Number));
  }
  if (!size && line1 >= 2 && values.length === line1 * 3 && values.every(Number.isFinite)) { // three curves: kept as a table like the others
    const at = (v, k) => { const x = clamp((v - min[k]) / (max[k] - min[k])) * (line1 - 1), i = Math.min(line1 - 2, Math.floor(x)), a = values[i * 3 + k]; return clamp(a + (values[i * 3 + 3 + k] - a) * (x - i)); };
    return { size: 33, data: Uint16Array.from({ length: 33 ** 3 * 3 }, (_, i) => { const n = Math.floor(i / 3), k = i % 3; return Math.round(at([n % 33, Math.floor(n / 33) % 33, Math.floor(n / 1089)][k] / 32, k) * 65535); }) };
  }
  if (!(size >= 2 && size <= 129) || values.length !== size ** 3 * 3 || values.some(v => !Number.isFinite(v))) throw new Error('file này không phải LUT dạng .cube.');
  const data = Uint16Array.from(values, (v, i) => Math.round(clamp((v - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535));
  if (size <= 33) return { size, data };
  const small = new Uint16Array(33 ** 3 * 3), big = { size, data };
  for (let i = 0; i < 33 ** 3; i++) small.set(lookUp(big, i % 33 / 32, Math.floor(i / 33) % 33 / 32, Math.floor(i / 1089) / 32).map(v => Math.round(v * 65535)), i * 3);
  return { size: 33, data: small };
}

/** A log recording made into colours of a screen, as ios/Log.swift does it: 'wide' keeps it grey and only turns its BT.2020 colours into BT.709, 'log' develops it with the dials of Delog (-1 to 1). */
export function developed([...rgb], code, { ev = 0, warm = 0, green = 0, bite = 0 } = {}) {
  if (code === 'plain') return rgb;
  const wide = code === 'wide', light = v => wide ? Math.max(0, v) ** 2.2 : v >= 47.28711236 * (0.01 + 0.05641088) ** 2 ? 2 ** ((v - 0.69336945) / 0.08550479) - 0.00964052 : Math.sqrt(Math.max(0, v) / 47.28711236) - 0.05641088; // Apple Log Profile White Paper
  const n = 1.2 + 0.35 * Math.max(-1, Math.min(1, bite)), shown = 0.118, peak = light(1) ** n, g = 0.18 ** n, s = g * (1 - shown) / (shown - g / peak), a = (peak + s) / peak;
  const tone = x => x <= 0 ? 0 : wide ? Math.min(1, x) ** (1 / 2.2) : Math.min(1, a * x ** n / (x ** n + s)) ** (1 / 2.4);
  const gain = [2 ** (0.5 * warm + 0.15 * green), 2 ** (-0.3 * green), 2 ** (-0.5 * warm + 0.15 * green)], bright = 2 ** (3 * ev) / (0.2627 * gain[0] + 0.678 * gain[1] + 0.0593 * gain[2]);
  const [r, G, b] = rgb.map((v, i) => light(v) * gain[i] * bright), out = [1.6605 * r - 0.5876 * G - 0.0728 * b, -0.1246 * r + 1.1329 * G - 0.0083 * b, -0.0182 * r - 0.1006 * G + 1.1187 * b], most = Math.max(...out);
  const held = c => { const far = (most - c) / most; return far <= 0.75 ? c : most * 0.25 * Math.exp(-(far - 0.75) / 0.25); };
  return most > 0 ? out.map(c => tone(held(c))) : [0, 0, 0];
}
/** A rule as the text of a .cube file, red fastest. Plain letters only: not every camera app reads others. */
export function cubeText(rule, title, n = CUBE) {
  const t = tableFor(rule, n), lines = [`TITLE "${plainName(title)}"`, `LUT_3D_SIZE ${n}`, ''];
  for (let i = 0; i < t.length; i += 4) lines.push([t[i], t[i + 1], t[i + 2]].map(v => clamp(v).toFixed(6)).join(' '));
  return lines.join('\n') + '\n';
}
export const plainName = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w .-]+/g, '-').replace(/^[ .-]+|[ .-]+$/g, '').slice(0, 60) || 'Cap Nhanh';
