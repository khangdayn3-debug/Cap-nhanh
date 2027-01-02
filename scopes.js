// Scopes: drawn from the picture on show, as the phone made it. Values are those of the file that is exported, 0 to 1.
export const KINDS = [['hist', 'Histogram'], ['wave', 'Waveform'], ['parade', 'RGB Parade'], ['vector', 'Vectorscope']];
const INK = [[255, 90, 90], [80, 230, 120], [90, 150, 255]];
export const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Cb and Cr of BT.709, -0.5 to 0.5, for values 0 to 1. */
export const chromaOf = (r, g, b) => { const y = lumaOf(r, g, b); return [(b - y) / 1.8556, (r - y) / 1.5748]; };
export const SKIN = Math.atan2(0.8401, -0.5424); // the line of skin, 123 degrees from Cb, where the I axis of television lies

/** How many points have each value: { r, g, b, y } of 256, and the share burnt out and drowned. */
export function count(data) {
  const out = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), y: new Uint32Array(256), high: 0, low: 0 }, n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    out.r[r]++; out.g[g]++; out.b[b]++; out.y[Math.round(lumaOf(r, g, b))]++;
    if (Math.max(r, g, b) >= 253) out.high++; if (Math.max(r, g, b) <= 3) out.low++;
  }
  out.high /= n; out.low /= n;
  return out;
}

export function draw(c, { width, height, data }, kind) {
  const W = c.width = 300, H = c.height = kind === 'vector' ? 300 : 180, ctx = c.getContext('2d'), sheet = ctx.createImageData(W, H), heat = new Float32Array(W * H * 3);
  const dot = (x, y, ink, k) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const at = (y * W + x) * 3; for (let i = 0; i < 3; i++) heat[at + i] += ink[i] * k; };
  if (kind === 'hist') {
    const all = count(data), most = Math.max(1, ...['r', 'g', 'b'].map(k => all[k].slice(2, 254).reduce((a, b) => Math.max(a, b), 0)));
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
    [['r', 'rgb(200 50 50)'], ['g', 'rgb(40 170 70)'], ['b', 'rgb(50 90 220)']].forEach(([k, ink]) => { ctx.fillStyle = ink; for (let i = 0; i < 256; i++) { const h = Math.min(1, Math.sqrt(all[k][i] / most)) * (H - 20); ctx.fillRect(i / 256 * W, H - h, W / 256 + 0.5, h); } });
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#fff'; ctx.beginPath(); for (let i = 0; i < 256; i++) ctx.lineTo(i / 256 * W, H - Math.min(1, Math.sqrt(all.y[i] / most)) * (H - 20)); ctx.stroke();
    ctx.fillStyle = '#ddd'; ctx.font = '12px sans-serif'; ctx.fillText(`Bệt ${(all.low * 100).toFixed(1)}%`, 6, 14); ctx.textAlign = 'right'; ctx.fillText(`Cháy ${(all.high * 100).toFixed(1)}%`, W - 6, 14);
    return;
  }
  const k = 60 * W / (width * height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    if (kind === 'wave') dot(x / width * W, (1 - lumaOf(r, g, b)) * (H - 1), [1, 1, 1], k * 90);
    else if (kind === 'parade') [r, g, b].forEach((v, n) => dot((n + 0.02 + x / width * 0.96) * W / 3, (1 - v) * (H - 1), INK[n].map(v => v / 255), k * 60));
    else { const [cb, cr] = chromaOf(r, g, b); dot((0.5 + cb * 0.95) * W, (0.5 - cr * 0.95) * H, [0.4 + r, 0.4 + g, 0.4 + b], k * 60); }
  }
  for (let i = 0; i < W * H; i++) { for (let n = 0; n < 3; n++) sheet.data[i * 4 + n] = 17 + 238 * (1 - Math.exp(-heat[i * 3 + n] / 120)); sheet.data[i * 4 + 3] = 255; }
  ctx.putImageData(sheet, 0, 0);
  ctx.strokeStyle = 'rgb(255 255 255 / .18)'; ctx.beginPath();
  if (kind === 'vector') {
    ctx.arc(W / 2, H / 2, W * 0.475, 0, 7); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.strokeStyle = 'rgb(255 190 140 / .8)'; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 + Math.cos(SKIN) * W * 0.475, H / 2 - Math.sin(SKIN) * H * 0.475); ctx.stroke();
    ctx.fillStyle = '#ccc'; ctx.font = '11px sans-serif'; [['R', 1, 0, 0], ['Y', 1, 1, 0], ['G', 0, 1, 0], ['C', 0, 1, 1], ['B', 0, 0, 1], ['M', 1, 0, 1]].forEach(([t, ...v]) => { const [cb, cr] = chromaOf(...v.map(x => x * 0.75)); ctx.fillText(t, (0.5 + cb * 0.95) * W - 4, (0.5 - cr * 0.95) * H + 4); });
  } else { for (const v of [0.25, 0.5, 0.75]) { ctx.moveTo(0, v * H); ctx.lineTo(W, v * H); } ctx.stroke(); }
}
