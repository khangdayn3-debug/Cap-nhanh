// Transitions between two pieces of the main track. They take no time: around the cut the piece that is not playing stands
// still, the next one at its first picture, the last one at its last, so voice and captions stay where they are and only one
// file is being played at a time. look() describes a moment for both the preview (CSS) and the finished video (canvas).
const ease = x => x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
const push = (dx, dy) => x => { const e = ease(x); return { a: { x: -dx * e, y: -dy * e }, b: { x: dx * (1 - e), y: dy * (1 - e) } }; };
const dip = x => x < 0.5 ? { a: { o: 1 - 2 * x } } : { b: { o: 2 * x - 1 } };

/**
 * look(x), x from 0 to 1 with the cut at 0.5: { a, b }, the picture before and the one after, left out when not seen. Of each: o opacity,
 * x and y the shift in widths and heights, s scale, r degrees, and what is seen of it: inset [top, right, bottom, left] as parts, round and bands from 0 to 1.
 * `behind`: the colour under them; `over`: which one lies on top, b unless told.
 */
export const KINDS = {
  dissolve: { name: 'Hòa tan', look: x => ({ a: {}, b: { o: x } }) },
  black: { name: 'Qua đen', look: dip },
  white: { name: 'Chớp trắng', behind: '#fff', look: dip },
  left: { name: 'Đẩy trái', look: push(1, 0) },
  right: { name: 'Đẩy phải', look: push(-1, 0) },
  up: { name: 'Đẩy lên', look: push(0, 1) },
  down: { name: 'Đẩy xuống', look: push(0, -1) },
  cover: { name: 'Trượt đè', look: x => ({ a: { x: -0.3 * ease(x) }, b: { x: 1 - ease(x) } }) },
  in: { name: 'Phóng vào', look: x => ({ a: { s: 1 + 1.2 * ease(x) }, b: { s: 0.5 + 0.5 * ease(x), o: ramp(x, 0.3, 0.7) } }) },
  out: { name: 'Thu ra', over: 'a', look: x => ({ a: { s: 1 - 0.5 * ease(x), o: 1 - ramp(x, 0.3, 0.7) }, b: { s: 1.6 - 0.6 * ease(x) } }) },
  spin: { name: 'Xoay', look: x => { const e = ease(x); return { a: { r: 30 * e, s: 1 + e }, b: { r: 30 * e - 30, s: 2 - e, o: ramp(x, 0.4, 0.6) } }; } },
  shake: { name: 'Rung giật', look: x => { const k = 1 - Math.abs(2 * x - 1); return { [x < 0.5 ? 'a' : 'b']: { x: 0.06 * k * Math.sin(x * 40), y: 0.05 * k * Math.cos(x * 53), s: 1 + 0.2 * k } }; } },
  wipe: { name: 'Quét ngang', look: x => ({ a: {}, b: { inset: [0, 0, 0, 1 - ease(x)] } }) },
  split: { name: 'Mở đôi', look: x => ({ a: {}, b: { inset: [0, (1 - ease(x)) / 2, 0, (1 - ease(x)) / 2] } }) },
  circle: { name: 'Mở tròn', look: x => ({ a: {}, b: { round: ease(x) } }) },
  blinds: { name: 'Rèm lá', look: x => ({ a: {}, b: { bands: ease(x) } }) }
};
const BANDS = 8;

/** The transition going on at t, within shot i: { kind, x, late }; `late` in its second half, when the picture before is the one that stands still. */
export function crossing(shots, i, t) {
  const { start, enter } = shots[i], next = shots[i + 1];
  if (enter && t < start + enter.half) return { kind: enter.kind, x: 0.5 + (t - start) / enter.half / 2, late: true };
  if (next?.enter && t > next.start - next.enter.half) return { kind: next.enter.kind, x: 0.5 - (next.start - t) / next.enter.half / 2, late: false };
  return null;
}

const pc = v => +(v * 100).toFixed(2) + '%';
/** The same for an element that fills the frame. */
export function css({ o = 1, x = 0, y = 0, s = 1, r = 0, inset, round, bands }) {
  const strips = bands !== undefined && Array.from({ length: BANDS }, (_, i) => { const a = pc(i / BANDS), b = pc((i + bands) / BANDS); return `0% ${a},100% ${a},100% ${b},0% ${b}`; });
  return {
    opacity: String(o), transform: `translate(${pc(x)},${pc(y)}) rotate(${+r.toFixed(2)}deg) scale(${+s.toFixed(4)})`,
    clipPath: inset ? `inset(${inset.map(pc).join(' ')})` : round !== undefined ? `circle(${pc(round * Math.SQRT1_2)})` : strips ? `polygon(${strips.join()})` : 'none' // 100% of a circle is the diagonal divided by the root of 2
  };
}
/** Draws a picture of w by h, filling the canvas, that way. `zoom`: of the camera. */
export function drawLook(ctx, picture, w, h, { o = 1, x = 0, y = 0, s = 1, r = 0, inset, round, bands }, zoom = 1) {
  const { width: W, height: H } = ctx.canvas, k = Math.max(W / w, H / h);
  ctx.save();
  ctx.globalAlpha = o;
  ctx.translate(W / 2 + x * W, H / 2 + y * H); ctx.rotate(r * Math.PI / 180); ctx.scale(s * zoom, s * zoom); ctx.translate(-W / 2, -H / 2);
  if (inset || round !== undefined || bands !== undefined) {
    ctx.beginPath();
    if (inset) ctx.rect(inset[3] * W, inset[0] * H, (1 - inset[1] - inset[3]) * W, (1 - inset[0] - inset[2]) * H);
    else if (round !== undefined) ctx.arc(W / 2, H / 2, round * Math.hypot(W, H) / 2, 0, 2 * Math.PI);
    else for (let i = 0; i < BANDS; i++) ctx.rect(0, i / BANDS * H, W, bands / BANDS * H);
    ctx.clip();
  }
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); // what a picture has beyond the frame is not part of it
  ctx.drawImage(picture, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
  ctx.restore();
}
