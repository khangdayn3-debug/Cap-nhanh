// Writes an edited video: the shots of the timeline one after the other, captions on top, with the mixed sound.
import { Input, Output, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS, CanvasSink, CanvasSource, AudioBufferSource, QUALITY_HIGH, canEncodeAudio } from 'mediabunny';
import { mix, HZ } from './mixer.js';
import { filmOf } from './encoder.js';
import { KINDS, crossing, drawLook } from './transitions.js';

const open = file => new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryVideoTrack();
const even = v => Math.round(v / 2) * 2;

/** How much picture a file has: its frames, their seconds and bits per second; null when there is none. */
export async function pictureOf(file) {
  const track = await open(file);
  if (!track) return null;
  const { packetCount: frames, averageBitrate: bits } = await track.computePacketStats();
  return { frames, bits, secs: await track.computeDuration() };
}
/** Throws when a finished video lacks a good part of the picture it should have: phones can stop reading or writing one without an error. */
export async function verify(blob, want) {
  const got = await pictureOf(blob);
  if (!got || got.frames < want.frames * 0.9 || got.secs < want.secs - 1) throw new Error(`file bị mất hình (${got ? `${got.frames}/${Math.round(want.frames)}` : 0} khung)`);
  return got;
}

/** `size` is that of the result; every picture is cropped to fill it. `way`: from pick(), to write past the library's encoder. Returns an MP4 Blob, or null when `signal` stopped it. */
export async function renderEdit({ shots, sounds, length, fileOf, size: { width, height }, camera, drawOverlay, onProgress, signal, way }) {
  const { averagePacketRate } = await (await open(fileOf())).computePacketStats(120);
  const FPS = Math.max(24, Math.min(60, Math.round(averagePacketRate) || 30)), total = Math.max(1, Math.round(length * FPS));
  const make = () => Object.assign(document.createElement('canvas'), { width, height }), frame = make(), overlay = make();
  const ctx = frame.getContext('2d'), octx = overlay.getContext('2d');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const film = way && filmOf(way, frame, FPS), pictures = film || new CanvasSource(frame, { codec: 'avc', bitrate: QUALITY_HIGH });
  output.addVideoTrack(film ? film.track : pictures, { frameRate: FPS });
  let sound = null, mixed = null, heard = 0;
  if (sounds.length) {
    if (!await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: HZ, bitrate: QUALITY_HIGH })) throw new Error('trình duyệt này không ghi được âm thanh đã trộn, hãy cập nhật iOS.');
    output.addAudioTrack(sound = new AudioBufferSource({ codec: 'aac', bitrate: QUALITY_HIGH }));
    mixed = mix(sounds, 0, length, fileOf);
  }
  /** Writes the sound up to t, so that both tracks grow together. */
  async function listen(t) {
    while (mixed && heard <= t) {
      const { value, done } = await mixed.next();
      if (done) { mixed = null; sound.close(); return; }
      await sound.add(value);
      heard += value.duration;
    }
  }
  let n = 0, before = null, after = null; // the shot being written; pictures that stand still in a transition: the last one of the shot before, the first one of the next
  /** Keeps a picture for later, no larger than needed. */
  function keep(picture, w, h) {
    const c = document.createElement('canvas'), k = Math.min(1, 1.4 * Math.max(width / w, height / h));
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    return c;
  }
  async function firstOf(s) {
    if (s.still) { const b = await createImageBitmap(fileOf(s.media)), c = keep(b, b.width, b.height); b.close(); return c; }
    const track = await open(fileOf(s.media)), got = await new CanvasSink(track, { width, height, fit: 'cover' }).getCanvas(Math.max(await track.getFirstTimestamp(), s.from));
    return got && got.canvas;
  }
  async function write(i, picture, w, h) {
    signal.throwIfAborted();
    const t = i / FPS;
    await listen(t);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
    const zoom = camera ? camera(t) : 1, cross = picture && crossing(shots, n, t), mate = cross && (cross.late ? before : after);
    if (mate) {
      const { look, behind = '#000', over = 'b' } = KINDS[cross.kind], now = look(cross.x), sides = { a: cross.late ? mate : picture, b: cross.late ? picture : mate };
      ctx.fillStyle = behind; ctx.fillRect(0, 0, width, height);
      for (const side of over === 'b' ? 'ab' : 'ba') if (now[side]) drawLook(ctx, sides[side], ...(sides[side] === mate ? [mate.width, mate.height] : [w, h]), now[side], zoom);
    } else if (picture) drawLook(ctx, picture, w, h, {}, zoom);
    octx.clearRect(0, 0, width, height);
    drawOverlay(octx, t, width, height, frame);
    ctx.drawImage(overlay, 0, 0);
    await pictures.add(t, 1 / FPS);
    if (i % 10 === 0) onProgress?.(i / total);
  }
  try {
    await output.start();
    for (const s of shots) {
      n = shots.indexOf(s);
      const first = Math.ceil(s.start * FPS - 1e-6), last = Math.min(total, Math.ceil(s.end * FPS - 1e-6));
      if (last <= first) continue;
      const leave = shots[n + 1]?.enter;
      if (after) after.width = 0;
      after = leave ? await firstOf(shots[n + 1]) : null; // before this shot is read: one decoder at a time
      const done = (picture, w, h) => { if (before) before.width = 0; before = leave ? keep(picture, w, h) : null; };
      if (s.gap || s.still) {
        const picture = s.still ? await createImageBitmap(fileOf(s.media)) : null;
        for (let i = first; i < last; i++) await write(i, picture, picture?.width, picture?.height);
        if (picture) done(picture, picture.width, picture.height); // a gap has no transitions
        picture?.close();
        continue;
      }
      const track = await open(fileOf(s.media)), W = track.displayWidth, H = track.displayHeight, begin = await track.getFirstTimestamp();
      const spare = camera ? Math.max(1, Math.min(1.4, W / width, H / height)) : 1; // zooming needs more pixels than the output shows, as far as the file has them
      const size = { width: even(width * spare), height: even(height * spare) }, sink = new CanvasSink(track, { ...size, fit: 'cover', poolSize: 2 });
      const times = (function* () { for (let i = first; i < last; i++) yield Math.max(begin, s.from + i / FPS - s.start); })();
      let i = first;
      for await (const wrapped of sink.canvasesAtTimestamps(times)) {
        if (!wrapped) break;
        await write(i++, wrapped.canvas, size.width, size.height);
        if (i === last) done(wrapped.canvas, size.width, size.height);
      }
      if (i < last) throw new Error('decoding gave no picture');
    }
    await listen(Infinity);
    await pictures.close();
    await output.finalize();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (e) {
    await output.cancel().catch(() => {});
    if (signal.aborted) return null;
    throw e;
  } finally {
    film?.stop();
    mixed?.return();
    for (const c of [before, after]) if (c) c.width = 0;
    frame.width = overlay.width = 0; // let iOS reclaim the canvases
  }
}
