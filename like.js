// The colours of a picture for a video: what tells one look from another is measured in both, the light, the cast on greys and what became of
// each hue, and a table is made that leads from one to the other. Only as far as both have something in common: a sky says nothing about a face.
import { skin } from './color.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, k) => a + (b - a) * k, ease = (x, a, b) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, unlin = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** Oklab, where equal steps look equal. */
export function toLab([r, g, b]) {
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function light([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** Back to a colour the screen can show, paling it as far as it takes. */
function fromLab([L, A, B]) {
  L = clamp(L);
  const fits = k => light([L, A * k, B * k]).every(v => v > -0.0005 && v < 1.0005);
  let k = 1;
  if (!fits(1)) { let lo = 0; for (let n = 0; n < 10; n++) { const mid = (lo + k) / 2; if (fits(mid)) lo = mid; else k = mid; } k = lo; }
  return light([L, A * k, B * k]).map(v => clamp(unlin(clamp(v))));
}

const ZONES = [0.25, 0.5, 0.75, 0.95], HUES = 18, TURN = 2 * Math.PI, WIDE = 0.35; // radians around a hue that count as near
const round = h => h - TURN * Math.round(h / TURN); // -π to π

function look(points) {
  const Ls = points.map(p => p[0]).sort((a, b) => a - b), at = q => Ls[Math.min(Ls.length - 1, Math.floor(q * Ls.length))];
  const casts = ZONES.map(z => { let n = 0, a = 0, b = 0; for (const p of points) { const c = Math.hypot(p[1], p[2]), w = Math.exp(-(((p[0] - z) / 0.13) ** 2)) * (1 - ease(c, 0.03, 0.07)); n += w; a += w * p[1]; b += w * p[2]; } return { n: n / points.length, a: a / (n || 1), b: b / (n || 1) }; });
  const hues = Array.from({ length: HUES }, () => ({ n: 0, c: 0, L: 0 }));
  for (const [L, a, b] of points) { const c = Math.hypot(a, b), w = ease(c, 0.025, 0.06); if (!w) continue; const s = hues[Math.floor((Math.atan2(b, a) / TURN + 1) * HUES) % HUES]; s.n += w; s.c += w * c; s.L += w * L; }
  for (const s of hues) if (s.n) { s.c /= s.n; s.L /= s.n; s.n /= points.length; }
  return { at, casts, hues };
}
/** What lies near a hue: how much, and its mean hue (as a way from h), colour and light. */
function near(hues, h, wide) {
  let n = 0, d = 0, c = 0, L = 0;
  hues.forEach((s, i) => { const away = round((i + 0.5) / HUES * TURN - h), w = s.n * Math.exp(-((away / wide) ** 2)); n += w; d += w * away; c += w * s.c; L += w * s.L; });
  return { n, d: d / (n || 1), c: c / (n || 1), L: L / (n || 1) };
}

/** `from`, `to`: colours ([r, g, b], 0 to 1) from the video and from the picture. Returns a table like parseCube does. */
export function likeness(from, to, size = 25) {
  const a = from.map(toLab), A = look(a), B = look(to.map(toLab));
  // light: the same share of the picture as dark or as bright, but never bent so hard that it breaks, and less so when they show different things
  const much = l => l.hues.reduce((n, x) => n + x.n, 0), alike = A.hues.reduce((n, x, i) => n + Math.min(x.n + (A.hues[(i + 1) % HUES].n + A.hues[(i + HUES - 1) % HUES].n) / 2, B.hues[i].n), 0) / Math.max(0.05, much(A), much(B)), same = ease(alike, 0.3, 0.7), go = mix(0.4, 0.85, same);
  const steps = 64, curve = new Float64Array(steps + 1), qs = [0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95, 0.99];
  const knots = [[0, Math.min(0.12, B.at(0.005) * 0.6)], ...qs.map(q => [A.at(q), mix(A.at(q), B.at(q), go)]), [1, mix(1, Math.max(0.9, B.at(0.998)), go)]];
  const wanted = x => { let i = 0; while (i < knots.length - 2 && x > knots[i + 1][0]) i++; const [x0, y0] = knots[i], [x1, y1] = knots[i + 1]; return x1 - x0 < 1e-4 ? y1 : mix(y0, y1, clamp((x - x0) / (x1 - x0))); };
  const mid = Math.round(clamp(A.at(0.5), 0.2, 0.8) * steps), least = mix(0.8, 0.5, go) / steps, most = 1.9 / steps;
  curve[mid] = clamp(wanted(mid / steps), mid / steps - 0.16, mid / steps + 0.16);
  for (let i = mid + 1; i <= steps; i++) curve[i] = clamp(wanted(i / steps), curve[i - 1] + least, curve[i - 1] + most);
  for (let i = mid - 1; i >= 0; i--) curve[i] = clamp(wanted(i / steps), curve[i + 1] - most, curve[i + 1] - least);
  for (let n = 0; n < 12; n++) { const old = curve.slice(); for (let i = 1; i < steps; i++) curve[i] = (old[i - 1] + 2 * old[i] + old[i + 1]) / 4; }
  const tone = L => { const p = clamp(L) * steps, i = Math.min(steps - 1, Math.floor(p)); return clamp(mix(curve[i], curve[i + 1], p - i)); };
  // greys: the cast that the picture has and the video has not
  const C = look(a.map(([L, x, y]) => [tone(L), x, y])), sure = ZONES.map((_, i) => Math.min(1, C.casts[i].n / 0.01) * Math.min(1, B.casts[i].n / 0.01));
  const all = sure.reduce((x, y) => x + y, 0) || 1, casts = ZONES.map((_, i) => ['a', 'b'].map(k => (B.casts[i][k] - C.casts[i][k]) * sure[i])), mean = [0, 1].map(k => casts.reduce((s, c) => s + c[k], 0) / all);
  const cast = casts.map((c, i) => { const v = c.map((x, k) => x + mean[k] * (1 - sure[i])), far = Math.hypot(...v); return v.map(x => x * Math.min(1, mix(0.016, 0.045, same) / (far || 1)) * 0.85); });
  const tint = L => { const i = ZONES.findLastIndex(z => L >= z); if (i < 0) return cast[0].map(v => v * L / ZONES[0]); if (i === ZONES.length - 1) return cast[i].map(v => v * clamp((1.02 - L) / 0.07)); const k = (L - ZONES[i]) / (ZONES[i + 1] - ZONES[i]); return cast[i].map((v, n) => mix(v, cast[i + 1][n], k)); };
  const shade = ([L, x, y]) => { const l = tone(L), t = tint(l); return [l, x + t[0], y + t[1]]; };
  // hues: each goes to what the picture has nearest to it
  const D = look(a.map(shade)), moves = Array.from({ length: HUES }, (_, i) => {
    const h = i / HUES * TURN, mine = near(D.hues, h, WIDE), its = near(B.hues, h + mine.d, WIDE * 1.4), k = Math.min(1, mine.n / 0.012) * Math.min(1, its.n / 0.012);
    return [clamp(its.d, -0.45, 0.45) * k * 0.85, clamp(Math.log((its.c || 1) / (mine.c || 1)), -mix(0.2, 0.6, same), mix(0.35, 0.6, same)) * k * 0.85, clamp(its.L - mine.L, -0.16, 0.16) * k * 0.6];
  });
  const rule = rgb => {
    const [L, x, y] = shade(toLab(rgb)), c = Math.hypot(x, y), w = ease(c, 0.01, 0.07);
    if (!w) return fromLab([L, x, y]);
    const h = Math.atan2(y, x), p = (h / TURN + 1) % 1 * HUES, i = Math.floor(p) % HUES, m = moves[i].map((v, n) => mix(v, moves[(i + 1) % HUES][n], p - Math.floor(p)) * w), s = skin(rgb), turn = h + m[0] * (1 - 0.6 * s), far = c * Math.exp(m[1] * (1 - 0.5 * s));
    return fromLab([L + m[2] * (1 - 0.5 * s) * 4 * L * (1 - L), far * Math.cos(turn), far * Math.sin(turn)]);
  };
  const data = new Uint16Array(size ** 3 * 3), n = size - 1;
  for (let i = 0; i < size ** 3; i++) data.set(rule([i % size / n, Math.floor(i / size) % size / n, Math.floor(i / size / size) / n]).map(v => Math.round(v * 65535)), i * 3);
  return { size, data, alike };
}

/** Some thousand colours of a picture of w by h points (RGBA bytes), without its edges. A screenshot of a phone is mostly buttons above and below: its middle is taken. Flat black and white are bars and letters. */
export function colours({ data, width: w, height: h }) {
  const tall = h / w > 1.95 || w / h > 1.95, [x0, x1, y0, y1] = tall && h > w ? [0.02, 0.84, 0.15, 0.74] : [0.03, 0.97, 0.03, 0.97], out = [], step = Math.max(1, Math.sqrt(w * h * (x1 - x0) * (y1 - y0) / 8000));
  for (let y = h * y0; y < h * y1; y += step) for (let x = w * x0; x < w * x1; x += step) {
    const i = (Math.floor(y) * w + Math.floor(x)) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) > 5 && Math.min(r, g, b) < 252) out.push([r / 255, g / 255, b / 255]);
  }
  return out;
}
