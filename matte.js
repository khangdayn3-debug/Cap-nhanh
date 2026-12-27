// Cuts the speaker out of the picture, on the phone itself, so captions can stand behind them. The model (Google's selfie
// segmenter, 250 KB, plus its 14 MB runtime) is only fetched when the option is first used.
import { framesAt } from './lib/media.js';
import { native, call, on, pathOf } from './lib/core.js';

export const STEP = 0.5;
const W = 256, H = 256; // the size the model works at, whatever the shape of the picture
let model = null;
export const loadMatte = async () => native || (model ||= (async () => {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
  return ImageSegmenter.createFromOptions(await FilesetResolver.forVisionTasks('/matte'), {
    baseOptions: { modelAssetPath: '/matte/selfie_segmenter.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
  });
})().catch(e => { model = null; throw e; }));

const make = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
let small = null, mask = null;
/** Certainty per pixel that it belongs to a person. `draw(ctx, w, h)` paints the picture. */
function look(segmenter, draw) {
  small ||= make();
  draw(small.getContext('2d'), W, H);
  const result = segmenter.segment(small), sure = result.confidenceMasks[0].getAsFloat32Array().slice();
  result.close();
  return sure;
}

/** The person as an opaque shape on a transparent canvas, to erase whatever should be behind them. */
export function cutout(segmenter, draw) {
  mask ||= make();
  const sure = look(segmenter, draw), image = new ImageData(W, H);
  for (let i = 0; i < sure.length; i++) { // the model's edge is soft: tighten it, or a rim of background shows around the hair
    const x = Math.max(0, Math.min(1, (sure[i] - 0.4) / 0.4));
    image.data[i * 4 + 3] = 255 * x * x * (3 - 2 * x);
  }
  mask.getContext('2d').putImageData(image, 0, 0);
  return mask;
}

/** Where the head starts, 0 (top) to 1, every STEP seconds; 1 when nobody is there. */
export async function findHeads(file, duration, box, onProgress, signal) {
  const count = Math.ceil(duration / STEP);
  if (native) {
    on('looking', onProgress);
    signal.addEventListener('abort', () => call('stop').catch(() => {}), { once: true });
    return call('heads', { path: await pathOf(file), step: STEP, count, w: box?.width, h: box?.height });
  }
  const segmenter = await loadMatte(), heads = [];
  const times = Array.from({ length: count }, (_, i) => i * STEP);
  for await (const picture of framesAt(file, times, box)) {
    signal.throwIfAborted();
    heads.push(picture ? topOf(look(segmenter, ctx => ctx.drawImage(picture, 0, 0, W, H))) : heads.at(-1) ?? 1);
    onProgress(heads.length / count);
    await new Promise(r => setTimeout(r)); // keep the page alive
  }
  return heads;
}
function topOf(sure) {
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) if (sure[y * W + x] > 0.5) n++;
    if (n > W * 0.05) return y / H;
  }
  return 1;
}

/** The highest the head gets on screen between two times, with the zoom of that moment. */
export function headBetween(heads, from, to, zoom) {
  let top = 1;
  for (let i = Math.max(0, Math.floor(from / STEP)); i <= Math.ceil(to / STEP) && i < heads.length; i++) {
    if (heads[i] < 1) top = Math.min(top, 0.5 + (heads[i] - 0.5) * zoom(Math.max(from, Math.min(to, i * STEP))));
  }
  return top;
}
