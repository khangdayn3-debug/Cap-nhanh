// Transitions between two pieces of the main track. They take no time: before the cut the old piece plays on under the effect,
// after it the new one, so voice and captions stay where they are. at() describes a moment; drawCross() paints it for the preview
// and the finished video of the browser, ios/Look.swift with the same numbers for the iPhone app.
const RATE = 30; // the effects are made for this many pictures a second: how far a moving one smears, how often the brush jumps

const PRESS = 0.33; // when the hand clicks
/** `secs`: how long it lasts unless told. `sound`: made in bells.js, `hit` its loudest moment; that falls on x = `at` of the transition. */
export const KINDS = {
  glitch: { name: 'Brush Glitch', secs: 0.5, at: 0, sound: { media: 'x-glitch', name: 'Nhiễu sóng', hit: 0, long: 0.5 } },
  slide: { name: 'Slide Left', secs: 0.45, at: 0.5, sound: { media: 'x-slide', name: 'Vút trầm', hit: 0.17, long: 0.65 } },
  flash: { name: 'Shake & Flash', secs: 0.35, at: 0.33, sound: { media: 'x-flash', name: 'Đèn flash', hit: 0.04, long: 0.5 } },
  click: { name: 'Hand Click', secs: 0.5, at: PRESS, sound: { media: 'x-click', name: 'Click chuột', hit: 0.005, long: 0.25 } }
};
const TIP = [0.72, 0.27]; // where the hand clicks, in parts of the frame

/** The transition going on at t, within shot i: { kind, x, secs }, x from 0 to 1 with the cut at 0.5. */
export function crossing(shots, i, t) {
  const { start, enter } = shots[i], next = shots[i + 1]?.enter;
  if (enter && t < start + enter.half) return { kind: enter.kind, x: 0.5 + (t - start) / enter.half / 2, secs: enter.half * 2 };
  if (next && t > shots[i + 1].start - next.half) return { kind: next.kind, x: 0.5 - (shots[i + 1].start - t) / next.half / 2, secs: next.half * 2 };
  return null;
}

/** How the picture stands at x: moved by dx (parts of the width), grown by s and turned by r degrees around `on`; split: how far red and blue part; gain: light. */
export function at(kind, x) {
  const late = x >= 0.5, p = Math.max(0, Math.min(1, late ? 2 - 2 * x : 2 * x)), m = { dx: 0, s: 1, r: 0, on: [0.5, 0.5], split: 0, gain: 1 }; // p: 0 at either end, 1 at the cut
  if (kind === 'glitch') m.split = 0.042 * p;
  if (kind === 'slide') m.dx = late ? 0.95 * p ** 4 : -1.1 * p ** 5.2;
  if (kind === 'flash') Object.assign(m, { dx: late ? 0.06 * p ** 6 : -0.04 * p ** 2, r: 12 * p ** 3, s: 1 + 0.12 * p ** 3 }, late && { split: 0.035 * p ** 5, gain: 1 + 0.9 * p ** 1.2 });
  if (kind === 'click') Object.assign(m, { on: TIP, s: late ? 1 - 0.55 * p ** 6 : 1 + 1.5 * p ** 7, r: late ? 3 * p ** 4 : 0 });
  return m;
}
const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Shift of every row of the picture, in parts of its width: a few bands where a dry brush was dragged across, others in every picture. */
export function brush(x, secs, rows) {
  const out = new Float64Array(rows), n = Math.floor(x * secs * RATE), power = Math.min(1, (1 - Math.abs(2 * x - 1)) * 2.2);
  if (power < 0.25) return out;
  for (let b = 0; b < 4; b++) {
    if (chance(n, b) < 0.3) continue;
    const middle = chance(n, b + 10), half = 0.03 + 0.1 * chance(n, b + 20);
    for (let i = Math.max(0, Math.floor((middle - half) * rows)); i < Math.min(rows, (middle + half) * rows); i++) out[i] += (chance(i, n + b) - 0.5) * 0.36 * power * (1 - ((i / rows - middle) / half) ** 2);
  }
  return out;
}
/** The hand and the rays of its click: { o, y, s, rays }, or null. y: how far below its place, in heights of the frame; rays: 0 to 1 on their way out. */
function hand(x) {
  if (x < 0.12 || x > 0.84) return null;
  const rays = (x - PRESS) / 0.12;
  return { o: Math.min(1, (x - 0.12) / 0.07, (0.84 - x) / 0.1), y: 0.06 * Math.max(0, 1 - (x - 0.12) / 0.16) ** 2, s: 1 - 0.14 * Math.max(0, 1 - Math.abs(x - PRESS) / 0.07), rays: rays > 0 && rays < 1 ? rays : null };
}
/** Its parts as rounded bars [x, y, w, h, degrees], the tip of the finger at 0, 0; one unit is a tenth of the width of the frame. */
const HAND = [[-0.21, 0, 0.42, 3, 0], [0.27, 1.75, 0.4, 1.2, 0], [0.72, 1.85, 0.4, 1.2, 0], [1.15, 2.05, 0.38, 1, 0], [-0.21, 2.3, 1.74, 1.7, 0], [-0.62, 1.75, 0.46, 1.75, -45]];

const spare = [];
function sheet(i, w, h) {
  const c = spare[i] ||= document.createElement('canvas');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = c.getContext('2d');
  ctx.globalCompositeOperation = 'copy'; // everything drawn takes the place of what was there
  return [c, ctx];
}
/** Paints a picture of w by h, filling the canvas. `zoom`: of the camera; `cross`: the transition it is in, if any. */
export function drawPicture(ctx, picture, w, h, zoom = 1, cross) {
  const { width: W, height: H } = ctx.canvas, k = Math.max(W / w, H / h) * zoom, fill = c => c.drawImage(picture, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
  if (!cross) return fill(ctx);
  const { kind, x, secs } = cross, [base, b] = sheet(0, W, H), [copy, c] = sheet(1, W, H), now = at(kind, x);
  fill(b);
  const moves = kind !== 'glitch', N = moves ? 24 : 1, open = (kind === 'click' ? 0.5 : 1) / RATE / secs; // how long the shutter stays open: a whole picture, half of one for the zoom
  ctx.save();
  for (let n = 0; n < N; n++) {
    const u = x + (moves ? n / (N - 1) - 0.5 : 0) * open, m = at(kind, x >= 0.5 ? Math.max(0.5, u) : Math.min(0.49999, u)), ox = m.on[0] * W, oy = m.on[1] * H;
    ctx.globalAlpha = 1 / (n + 1);
    if (kind === 'slide') { // beyond its edges they are drawn out
      ctx.setTransform(1, 0, 0, 1, m.dx * W, 0);
      ctx.drawImage(base, 0, 0, 1, H, -2 * W, 0, 2 * W + 1, H); ctx.drawImage(base, W - 1, 0, 1, H, W - 1, 0, 2 * W, H); ctx.drawImage(base, 0, 0);
    } else for (const i of moves ? [-1, 0, 1] : [0]) for (const j of moves ? [-1, 0, 1] : [0]) { // here it goes on as in a mirror
      ctx.setTransform(1, 0, 0, 1, ox + m.dx * W, oy); ctx.rotate(m.r * Math.PI / 180); ctx.scale(m.s, m.s); ctx.translate(i * W - ox, j * H - oy);
      if (i % 2) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      if (j % 2) { ctx.translate(0, H); ctx.scale(1, -1); }
      ctx.drawImage(base, 0, 0);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  if (kind === 'glitch') {
    const rows = Math.min(H, 320), step = H / rows;
    brush(x, secs, rows).forEach((d, i) => { if (d) for (const side of [0, d > 0 ? -1 : 1]) ctx.drawImage(base, 0, i * step, W, step, (d + side) * W, i * step, W, step); });
  }
  if (now.split > 0.0005) {
    c.drawImage(ctx.canvas, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    [['#f00', -1], ['#0f0', 0], ['#00f', 1]].forEach(([paint, side]) => {
      b.globalCompositeOperation = 'copy'; b.drawImage(copy, 0, 0);
      b.globalCompositeOperation = 'multiply'; b.fillStyle = paint; b.fillRect(0, 0, W, H);
      ctx.drawImage(base, side * now.split * W, 0);
    });
  }
  if (now.gain > 1) { c.drawImage(ctx.canvas, 0, 0); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = now.gain - 1; ctx.drawImage(copy, 0, 0); }
  ctx.restore();
  const it = kind === 'click' && hand(x);
  if (it) drawHand(ctx, it);
}
function drawHand(ctx, { o, y, s, rays }) {
  const { width: W, height: H } = ctx.canvas;
  ctx.save();
  ctx.globalAlpha = o; ctx.lineCap = 'round';
  ctx.translate(TIP[0] * W, (TIP[1] + y) * H); ctx.scale(W / 10, W / 10);
  if (rays !== null) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.12;
    for (let i = 0; i < 7; i++) { const a = Math.PI * (0.75 + i / 5), from = 0.45 + 0.75 * rays, to = from + 0.6 * Math.sin(Math.PI * rays); ctx.beginPath(); ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from); ctx.lineTo(Math.cos(a) * to, Math.sin(a) * to); ctx.stroke(); }
  }
  ctx.rotate(-Math.PI / 10); ctx.scale(s, s);
  for (const [paint, more] of [['#111', 0.04], ['#fff', 0]]) for (const [x, y, w, h, r] of HAND) { // the dark rim shows it on a white shirt
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2); ctx.rotate(r * Math.PI / 180);
    ctx.fillStyle = paint; ctx.beginPath(); ctx.roundRect(-w / 2 - more, -h / 2 - more, w + 2 * more, h + 2 * more, 0.19 + more); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
