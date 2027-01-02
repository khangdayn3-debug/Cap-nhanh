// The engine of professional colour: what is done to the light itself, before the dials of CapCut (color.js) touch the finished picture.
//   as filmed -> light in ACEScg -> what a layer does -> as filmed again, or through a tone mapping to the screen
// Every rule here looks at one colour alone and works in double precision without cutting anything off. gradePlan (grade.js) lays it into a table over
// the values of the file, which hold all of its light; the phone applies that table in the preview and in the export alike, and a .cube file gets the same.
import { side as ACES_SIDE, high as ACES_HIGH, data as ACES } from './aces.js';

/* ---------- colour spaces: matrices made from their published primaries and white points ---------- */
const D65 = [0.3127, 0.329], D60 = [0.32168, 0.33767];
export const PRIMARIES = { // red, green, blue, white as xy
  'rec709': [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06], D65], 'rec2020': [[0.708, 0.292], [0.17, 0.797], [0.131, 0.046], D65], 'p3': [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06], D65],
  'ap1': [[0.713, 0.293], [0.165, 0.83], [0.128, 0.044], D60], 'dwg': [[0.8, 0.313], [0.1682, 0.9877], [0.079, -0.1155], D65]
};
const XYZ = ([x, y]) => [x / y, 1, (1 - x - y) / y];
export const mul = (a, b) => a.map(row => [0, 1, 2].map(j => row.reduce((s, v, k) => s + v * b[k][j], 0)));
export const act = (m, v) => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
export function inverse([[a, b, c], [d, e, f], [g, h, i]]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map(r => r.map(v => v / k));
}
const diagonal = v => [[v[0], 0, 0], [0, v[1], 0], [0, 0, v[2]]];
function toXYZ([r, g, b, w]) {
  const m = [r, g, b].map(XYZ), columns = [0, 1, 2].map(i => m.map(c => c[i])), s = act(inverse(columns), XYZ(w));
  return mul(columns, diagonal(s));
}
export const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
export const CAT16 = [[0.401288, 0.650173, -0.051461], [-0.250268, 1.204414, 0.045854], [-0.002079, 0.048952, 0.953127]];
/** From light seen under one white to the same under another (von Kries, in the cones of `cat`). Whites as XYZ. */
export function adapt(from, to, cat = BRADFORD) {
  const a = act(cat, from), b = act(cat, to);
  return mul(inverse(cat), mul(diagonal(b.map((v, i) => v / a[i])), cat));
}
/** Linear light of one space into that of another. */
export function between(from, to) {
  const a = PRIMARIES[from], b = PRIMARIES[to], same = a[3] === b[3];
  return mul(inverse(toXYZ(b)), same ? toXYZ(a) : mul(adapt(XYZ(a[3]), XYZ(b[3])), toXYZ(a)));
}
const AP1 = toXYZ(PRIMARIES.ap1), LUMA = AP1[1];
const OKLMS = mul([[0.8189330101, 0.3618667424, -0.1288597137], [0.0329845436, 0.9293118715, 0.0361456387], [0.0482003018, 0.2643662691, 0.633851707]], mul(adapt(XYZ(D60), XYZ(D65)), AP1)); // Björn Ottosson's cones, which are meant for D65

/* ---------- stored values and light: 0.18 is a grey card, 1 about a white sheet ---------- */
const root = (v, p) => v < 0 ? -((-v) ** p) : v ** p;
const A = { r0: -0.05641088, rt: 0.01, c: 47.28711236, b: 0.00964052, g: 0.08550479, d: 0.69336945 }; // Apple Log Profile White Paper
const H = { a: 0.17883277, b: 0.28466892, c: 0.55991073, k: 3.4 }; // ITU-R BT.2100 HLG; k puts its white, 0.75, at 0.9 as in Log.swift
const PQ = { m: 0.1593017578125, n: 78.84375, a: 0.8359375, b: 18.8515625, c: 18.6875, k: 0.9 / 203 }; // SMPTE ST 2084; 203 nits are a white sheet (BT.2408)
/** [value to light, light to value, primaries, whether it holds the light of the scene rather than a finished picture, the light of its highest value] */
export const CODES = {
  plain: [v => root(v, 2.4), x => root(x, 1 / 2.4), 'rec709'], // BT.1886 with a true black
  srgb: [v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, x => x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055, 'rec709'], // IEC 61966-2-1
  log: [v => v >= A.c * (A.rt - A.r0) ** 2 ? 2 ** ((v - A.d) / A.g) - A.b : Math.sqrt(Math.max(0, v) / A.c) + A.r0, x => x >= A.rt ? A.g * Math.log2(x + A.b) + A.d : x > A.r0 ? A.c * (x - A.r0) ** 2 : 0, 'rec2020', true, 12.03],
  hlg: [v => H.k * (v <= 0.5 ? v * Math.abs(v) / 3 : (Math.exp((v - H.c) / H.a) + H.b) / 12), x => (x /= H.k) <= 1 / 12 ? Math.sqrt(Math.max(0, 3 * x)) : H.a * Math.log(12 * x - H.b) + H.c, 'rec2020', true, 3.4],
  pq: [v => { const p = Math.max(0, v) ** (1 / PQ.n); return 10000 * (Math.max(p - PQ.a, 0) / (PQ.b - PQ.c * p)) ** (1 / PQ.m) * PQ.k; }, x => { const y = (Math.max(0, x) / PQ.k / 10000) ** PQ.m; return ((PQ.a + PQ.b * y) / (1 + PQ.c * y)) ** PQ.n; }, 'rec2020', true, 44.3],
  cct: [v => v <= 0.155251141552511 ? (v - 0.0729055341958355) / 10.5402377416545 : 2 ** (v * 17.52 - 9.72), x => x <= 0.0078125 ? 10.5402377416545 * x + 0.0729055341958355 : (Math.log2(x) + 9.72) / 17.52, 'ap1', true, 16], // S-2016-001
  davinci: [v => v <= 0.02740668 ? v / 10.44426855 : 2 ** (v / 0.07329248 - 7) - 0.0075, x => x <= 0.00262409 ? x * 10.44426855 : (Math.log2(x + 0.0075) + 7) * 0.07329248, 'dwg', true, 16] // Blackmagic's white paper
};
CODES.p3 = [...CODES.srgb.slice(0, 2), 'p3'];
const toCct = CODES.cct[1], fromCct = CODES.cct[0];
/** Input spaces; '' is what the file says. */
export const SPACES = [['', 'Tự nhận'], ['plain', 'Rec.709'], ['srgb', 'sRGB'], ['p3', 'Display P3'], ['log', 'Apple Log'], ['hlg', 'HLG'], ['pq', 'PQ'], ['cct', 'ACEScct'], ['davinci', 'DaVinci WG']];
/** Tone mapping, one at a time. '' hands the light back in the code it came in, so that the rest of the app shows it as always. */
export const TONES = [['', 'Mặc định'], ['none', 'Không nén'], ['film', 'Film'], ['aces', 'ACES 2.0'], ['agx', 'AgX'], ['hable', 'Hable'], ['reinhard', 'Reinhard']];

/* ---------- the dials, kept in `color.pro`: [key, name, least, most, step] ---------- */
export const LIGHT = [['ev', 'Phơi sáng (EV)', -5, 5, 0.05], ['con', 'Tương phản', -100, 100, 1], ['piv', 'Điểm tựa (stop)', -3, 3, 0.1], ['toe', 'Cuộn vùng tối', 0, 100, 1], ['sho', 'Cuộn vùng sáng', 0, 100, 1],
  ['hi', 'Vùng sáng', -100, 100, 1], ['lo', 'Vùng tối', -100, 100, 1], ['near', 'Giữ chi tiết sáng tối', 0, 100, 1], ['wh', 'Trắng', -100, 100, 1], ['bl', 'Đen', -100, 100, 1]];
export const BALANCE = [['kel', 'Nhiệt độ', -100, 100, 1], ['tnt', 'Tint', -100, 100, 1]];
export const COLOURS = [['hue', 'Xoay màu (độ)', -180, 180, 1], ['sat', 'Bão hoà', -100, 100, 1], ['vib', 'Tươi màu', -100, 100, 1], ['lig', 'Độ sáng', -100, 100, 1], ['den', 'Đậm màu kiểu phim', 0, 100, 1], ['keep', 'Giữ màu da', 0, 100, 1]];
export const WHEELS = [['lift', 'Lift'], ['gamma', 'Gamma'], ['gain', 'Gain'], ['offset', 'Offset'], ['dark', 'Tối'], ['mid', 'Giữa'], ['bright', 'Sáng'], ['whole', 'Toàn bộ']]; // each [x, y, light, saturation], -1 to 1
export const ZONE = { from: -2.5, to: 1.5, soft: 1.5 }; // stops from the grey card where dark and bright meet the middle, and how softly
export const BANDS = [29, 55, 105, 142, 195, 255, 300, 345]; // where the eight colours of the panel lie on the wheel of OKLCH, in degrees
export const CURVES = [['all', 'RGB'], ['y', 'Luma'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam'], ['ls', 'Sáng → Bão hoà'], ['ss', 'Bão hoà → Bão hoà']]; // free points; the last two rest at a level 0.5

const ONLY_HOW = new Set(['piv', 'keep', 'near']); // these only say how others work
const moved = l => l?.some(x => x?.some?.(Boolean)), bentBy = (l, flat) => !!l && l.some(([x, y]) => Math.abs(y - (flat ? 0.5 : x)) > 1e-6);
const isFlat = k => k === 'ls' || k === 'ss';
/** Whether a layer does anything to the light; what is at rest is not run at all. */
export const lively = p => !!p && ([...LIGHT, ...BALANCE, ...COLOURS].some(([k]) => p[k] && !ONLY_HOW.has(k)) || Object.values(p.wheels || {}).some(w => w?.some(Boolean)) || !!moved(p.bands) || CURVES.some(([k]) => bentBy(p.curves?.[k], isFlat(k))));
/** Whether its highlights and shadows are to look at their neighbourhood, which no table can. */
export const nearby = p => !!(p?.near && (p.hi || p.lo));

/* ---------- curves ---------- */
/** A smooth curve through free points [[x, y]], sorted by x, that never overshoots (Fritsch–Carlson). Level beyond the ends. `round`: it closes at x = 1. */
export function monotone(points, round) {
  const p = round ? [[points.at(-1)[0] - 1, points.at(-1)[1]], ...points, [points[0][0] + 1, points[0][1]]] : points, n = p.length;
  if (n < 2) return () => p[0]?.[1] ?? 0;
  const d = p.slice(1).map(([x, y], i) => (y - p[i][1]) / Math.max(1e-6, x - p[i][0])), m = p.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  if (round) m[0] = m[n - 1] = 0;
  d.forEach((s, i) => { if (!s) { m[i] = m[i + 1] = 0; return; } const a = m[i] / s, b = m[i + 1] / s, r = a * a + b * b; if (r > 9) { const t = 3 / Math.sqrt(r); m[i] = t * a * s; m[i + 1] = t * b * s; } });
  return x => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    const i = Math.min(n - 2, p.findLastIndex(q => q[0] <= x)), h = Math.max(1e-6, p[i + 1][0] - p[i][0]), t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/* ---------- what a layer does ---------- */
/** The colour balance as a matrix on light in ACEScg: what was white under one lamp becomes white under ours. Grey keeps its light. */
export function balance(kel, tnt) {
  if (!kel && !tnt) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // along the line of daylight in even steps (mired) and across it; then the white of the working space is moved there
  const mired = 1e6 / 6000 + (kel || 0) * 0.7, T = 1e6 / mired, x = T < 7000 ? 0.244063 + 99.11 / T + 2.9678e6 / T ** 2 - 4.607e9 / T ** 3 : 0.23704 + 247.48 / T + 1.9018e6 / T ** 2 - 2.0064e9 / T ** 3, y = -3 * x * x + 2.87 * x - 0.275;
  const t0 = 6000, x0 = 0.244063 + 99.11 / t0 + 2.9678e6 / t0 ** 2 - 4.607e9 / t0 ** 3, y0 = -3 * x0 * x0 + 2.87 * x0 - 0.275;
  const uv = (x, y) => [4 * x / (-2 * x + 12 * y + 3), 6 * y / (-2 * x + 12 * y + 3)], xy = ([u, v]) => [3 * u / (2 * u - 8 * v + 4), 2 * v / (2 * u - 8 * v + 4)], at = uv(x, y), rest = uv(x0, y0), home = uv(...D60);
  const white = [home[0] + at[0] - rest[0], home[1] + at[1] - rest[1] - (tnt || 0) * 0.0002];
  const m = mul(inverse(AP1), mul(adapt(XYZ(D60), XYZ(xy(white)), CAT16), AP1)), y1 = act([LUMA], act(m, [1, 1, 1]))[0];
  return m.map(r => r.map(v => v / y1));
}
/** A wheel: { x, y } of the puck, 0 to 1 from the middle, as a push on red, green and blue that leaves their mean alone. */
export const puck = (x, y) => [0, 2 * Math.PI / 3, 4 * Math.PI / 3].map(a => x * Math.cos(a) + y * Math.sin(a));


const soft = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const stops = x => Math.log2(Math.max(x[0] * LUMA[0] + x[1] * LUMA[1] + x[2] * LUMA[2], 1e-6) / 0.18);
const UN_OKLMS = inverse(OKLMS);
/** OKLab of light in ACEScg. Made for the light of a screen; its a and b over L say the same at any exposure, and only those are used here. */
export function oklab(x) {
  const [l, m, s] = act(OKLMS, x).map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const unOklab = (L, a, b) => act(UN_OKLMS, [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map(v => v ** 3));
/** How many stops the highlight and shadow dials push light that lies `e` stops from the grey card. */
export const push = (p, e) => (p.hi || 0) / 100 * 1.5 * soft(-1.5, 2.5, e) + (p.lo || 0) / 100 * 2 * (1 - soft(-5.5, 0, e));

/** A layer as a rule on light in ACEScg. What it needs is worked out once. `apart`: without highlights and shadows, which are then done by the neighbourhood. */
export function layer(p, apart) {
  const v = k => (p[k] || 0) / 100, wheel = k => p.wheels?.[k] || [0, 0, 0, 0], far = (k, most) => { const [x = 0, y = 0, l = 0] = wheel(k); return puck(x, y).map(c => (c + l) * most); }, zone = { ...ZONE, ...p.zone };
  const whole = far('whole', 1), m = balance(p.kel, p.tnt).map((r, i) => r.map(x => x * 2 ** ((p.ev || 0) + whole[i])));
  const con = 2 ** v('con'), piv = 0.18 * 2 ** (p.piv || 0), toe = v('toe'), sho = v('sho'), s = !!(p.con || p.toe || p.sho), wh = v('wh'), bl = 2 * v('bl'), hilo = !apart && !!(p.hi || p.lo);
  const lgg = ['lift', 'gamma', 'gain', 'offset'].some(k => wheel(k).some(Boolean)), lift = far('lift', 0.08), gamma = far('gamma', 0.2).map(x => 2 ** -x), gain = far('gain', 0.2).map(x => 1 + x), offset = far('offset', 0.08);
  const zones = ['dark', 'mid', 'bright'].some(k => wheel(k).some(Boolean)), dark = far('dark', 1.5), mid = far('mid', 1.5), bright = far('bright', 1.5), satOf = k => 1 + (wheel(k)[3] || 0);
  const c = p.curves || {}, curve = k => bentBy(c[k], isFlat(k)) ? monotone(c[k]) : null, all = curve('all'), own = ['r', 'g', 'b'].map(curve), y = curve('y'), ls = curve('ls'), ss = curve('ss'), rgb = all || own.some(Boolean);
  // beyond its ends a curve runs on beside the line it came from, so that light above it is not lost
  const on = (f, x) => x < 0 ? f(0) + x : x > 1 ? f(1) + x - 1 : f(x);
  const bands = moved(p.bands) ? [0, 1, 2].map(k => monotone(BANDS.map((at, i) => [at / 360, (p.bands[i]?.[k] || 0) / 100 * [Math.PI / 6, 1, 0.3][k]]), true)) : null;
  const hue = v('hue') * 100 * Math.PI / 180, sat = 1 + v('sat'), vib = v('vib'), lig = v('lig') * 0.5, den = v('den'), keep = v('keep');
  const inColour = hue || sat !== 1 || vib || lig || den || bands || ls || ss ;
  return ([...x]) => {
    if (hilo) { const k = 2 ** push(p, stops(x) + (p.ev || 0)); x = x.map(c => c * k); } // all three alike: the hue stays
    x = act(m, x); // exposure and white balance
    if (s) x = x.map(c => { const e = Math.log2(Math.max(c, 1e-7) / piv) * con; return piv * 2 ** (e / (1 + Math.abs(e) / 6 * (e < 0 ? toe : sho))); }); // an S around the pivot: a power of light that bends towards both ends
    if (wh || bl) { const e = stops(x), k = 2 ** (wh * soft(0.8, 3.2, e) + bl * (1 - soft(-8, -3, e))); x = x.map(c => c * k); }
    if (lgg) x = x.map((c, i) => { const q = toCct(c) * gain[i], w = q + lift[i] * (1 - q); return fromCct(root(w, gamma[i]) + offset[i]); });
    if (rgb) x = x.map((c, i) => { let q = toCct(c); if (all) q = on(all, q); if (own[i]) q = on(own[i], q); return fromCct(q); });
    if (y) { const l = Math.max(1e-6, x[0] * LUMA[0] + x[1] * LUMA[1] + x[2] * LUMA[2]), k = Math.max(0, fromCct(on(y, toCct(l)))) / l; x = x.map(c => c * k); }
    let satur = satOf('whole');
    if (zones) { // the three weights always make one
      const e = stops(x), d = 1 - soft(zone.from - zone.soft, zone.from + zone.soft, e), b = soft(zone.to - zone.soft, zone.to + zone.soft, e), n = Math.max(0, 1 - d - b);
      x = x.map((c, i) => c * 2 ** (dark[i] * d + mid[i] * n + bright[i] * b));
      satur *= satOf('dark') * d + satOf('mid') * n + satOf('bright') * b;
    }
    if (!inColour && satur === 1) return x;
    const light = x[0] * LUMA[0] + x[1] * LUMA[1] + x[2] * LUMA[2];
    let [L, a, b] = oklab(x);
    if (L < 1e-4 || light <= 0) return x;
    let far = Math.hypot(a, b) / L, turn = Math.atan2(b, a), lighter = lig;
    const at = (turn / (2 * Math.PI) + 1) % 1, sure = soft(0.004, 0.05, far); // greys have no hue to go by
    const off = Math.abs(((at - 0.14 + 1.5) % 1) - 0.5), skin = (1 - soft(0.035, 0.085, off)) * soft(0.02, 0.06, far) * (1 - soft(0.2, 0.34, far)), free = 1 - keep * skin; // skin of every tone lies near 50 degrees
    let k = satur * (1 + (sat - 1) * free) * Math.max(0, 1 + vib * (1 - soft(0, 0.35, far)) * free);
    turn += hue * free;
    if (bands) { turn += bands[0](at) * sure; k *= Math.max(0, 1 + bands[1](at) * sure); lighter += bands[2](at) * sure; }
    if (ls) k *= 2 * ls(Math.max(0, Math.min(1, toCct(light))));
    if (ss) k *= 2 * ss(Math.min(1, far / 0.4));
    far *= Math.max(0, k);
    x = unOklab(L, L * far * Math.cos(turn), L * far * Math.sin(turn));
    const now = x[0] * LUMA[0] + x[1] * LUMA[1] + x[2] * LUMA[2], back = (now > 1e-7 ? light / now : 1) * 2 ** (3 * lighter - 2 * den * Math.min(far, 0.5)); // the light stays what it was, unless asked; film: the deeper a colour the darker
    return x.map(c => c * back);
  };
}

/* ---------- tone mapping: light in Rec.709 to a screen of Rec.709 ---------- */
/** A colour no screen of this kind can show is drawn in softly instead of being cut off, as in Log.swift. */
function held(x) {
  const most = Math.max(...x);
  return most <= 0 ? [0, 0, 0] : x.map(c => { const far = (most - c) / most; return far <= 0.75 ? c : most * 0.25 * Math.exp(-(far - 0.75) / 0.25); });
}
const M = { // AgX as in Filament (Apache-2.0), after Troy Sobotka and Blender: in BT.2020
  a: between('rec709', 'rec2020'), b: between('rec2020', 'rec709'),
  into: [[0.856627153315983, 0.0951212405381588, 0.0482516061458583], [0.137318972929847, 0.761241990602591, 0.101439036467562], [0.11189821299995, 0.0767994186031903, 0.811302368396859]],
  back: [[1.1271005818144368, -0.11060664309660323, -0.016493938717834573], [-0.1413297634984383, 1.157823702216272, -0.016493938717834257], [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]]
};
const agxCurve = v => { const x = Math.max(0, Math.min(1, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.5)), q = x * x, w = q * q; return 15.5 * w * q - 40.14 * w * x + 31.96 * w - 6.868 * q * x + 0.4298 * q + 0.1191 * x - 0.00232; };
const hable = x => (x * (0.15 * x + 0.05) + 0.004) / (x * (0.15 * x + 0.5) + 0.06) - 0.02 / 0.3;
let lattice = null;
/** ACES 2.0: a lattice made by the reference implementation; between its points, the corners of one tetrahedron. Light in ACEScg in, BT.1886 code out. */
export function aces(x) {
  lattice ??= new Uint16Array(Uint8Array.from(atob(ACES), c => c.charCodeAt(0)).buffer);
  const n = ACES_SIDE, v = x.map(c => Math.max(0, Math.min(1, toCct(c) / ACES_HIGH)) * (n - 1)), lo = v.map(c => Math.min(n - 2, Math.floor(c))), f = v.map((c, i) => c - lo[i]), step = [3, 3 * n, 3 * n * n];
  let at = lo[0] * step[0] + lo[1] * step[1] + lo[2] * step[2], left = 1;
  const out = [0, 0, 0], add = k => { for (let i = 0; i < 3; i++) out[i] += lattice[at + i] / 65535 * k; };
  for (const i of [0, 1, 2].sort((a, b) => f[b] - f[a])) { add(left - f[i]); left = f[i]; at += step[i]; }
  add(left);
  return out;
}
const TO709 = between('ap1', 'rec709');
/** Light in ACEScg as values for a Rec.709 screen (BT.1886). `peak`: the most light there can be; `bite`: the contrast dial of Delog. */
export function toned(x, tone, peak = 1, bite = 0) {
  if (tone === 'aces') return aces(x);
  let y = act(TO709, x);
  if (tone === 'film') { // the curve of Log.swift
    const n = 1.2 + 0.35 * bite, g = 0.18 ** n, top = Math.max(1.5, peak) ** n, s = g * (1 - 0.118) / (0.118 - g / top), a = (top + s) / top;
    y = held(y).map(c => a * c ** n / (c ** n + s));
  } else if (tone === 'agx') y = held(act(M.b, act(M.back, act(M.into, act(M.a, y).map(c => Math.max(0, c))).map(agxCurve)).map(c => Math.max(0, c) ** 2.2)));
  else if (tone === 'hable') y = held(y).map(c => hable(c * 2) / hable(11.2));
  else if (tone === 'reinhard') { // extended, by its light: the hue stays, and what is still too bright pales
    y = held(y);
    const l = 0.2126 * y[0] + 0.7152 * y[1] + 0.0722 * y[2], w = Math.max(1, peak), k = (1 + l / (w * w)) / (1 + l), most = Math.max(...y) * k;
    y = y.map(c => c * k);
    if (most > 1) { const g = Math.min(1, l * k), t = (1 - g) / Math.max(1e-6, most - g); y = y.map(c => g + (c - g) * t); }
  } else y = held(y); // nothing is pressed together: what is too bright burns out
  return y.map(c => Math.max(0, Math.min(1, c)) ** (1 / 2.4));
}

/* ---------- rules for tables: values of the file in, 0 to 1 ---------- */
const cached = new Map(), ways = (from, to) => { const key = from + to; if (!cached.has(key)) cached.set(key, between(from, to)); return cached.get(key); };
export const toLight = (rgb, code) => { const [of, , space] = CODES[code]; return act(ways(space, 'ap1'), rgb.map(of)); };
export const fromLight = (x, code) => { const [, of, space] = CODES[code]; return act(ways('ap1', space), x).map(of); };
/** A layer on a file of this kind: its values in, the same kind of values out. */
export function graded(p, code) { const rule = layer(p); return rgb => fromLight(rule(toLight(rgb, code)), code); }
/** The same when its highlights and shadows go by their neighbourhood: three tables. How far the light of a place is pushed (grey, 0.5 is not at all, 8 stops from end to end); the picture in stops, 18 of them from 0 to 1, on which a push is a sum; the rest, back to the file's values. Light below the lowest stop, which is black and noise, ends there. */
export function gradedNear(p, code) {
  const rest = layer(p, true);
  return [rgb => Array(3).fill(push(p, stops(toLight(rgb, code)) + (p.ev || 0)) / 8 + 0.5), rgb => toLight(rgb, code).map(x => (Math.log2(Math.max(x, 2 ** -12)) + 12) / 18), v => fromLight(rest(v.map(s => 2 ** (s * 18 - 12))), code)];
}
/** The whole way to the screen for a file of this kind: `space` is { in, tone } as chosen, `log` the dials of Delog, -1 to 1. */
export function shown(space, code, { ev = 0, warm = 0, green = 0, bite = 0 } = {}) {
  const from = space.in || code, [, , own, scene, peak = 1] = CODES[from], tone = space.tone || (scene ? 'film' : 'none'), gain = [2 ** (0.5 * warm + 0.15 * green), 2 ** (-0.3 * green), 2 ** (-0.5 * warm + 0.15 * green)], k = 2 ** (3 * ev) / (0.2627 * gain[0] + 0.678 * gain[1] + 0.0593 * gain[2]);
  const into = mul(ways(own, 'ap1'), diagonal(gain.map(g => g * k))), of = CODES[from][0];
  return rgb => toned(act(into, rgb.map(of)), tone, peak, bite);
}
