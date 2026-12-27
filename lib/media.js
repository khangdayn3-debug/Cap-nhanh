// Video I/O on the phone: probe, 16 kHz mono audio for Whisper, and MP4 export
// with the caption overlay burned in (WebCodecs via mediabunny, all on-device).
import {
  Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS,
  EncodedPacketSink, AudioBufferSink, CanvasSink, QUALITY_HIGH, ConversionCanceledError
} from 'mediabunny';
import { native, call, on, pathOf } from './core.js';

export const RATE = 16000;
const open = file => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

export async function probe(file) {
  if (native) return call('probe', { path: await pathOf(file) });
  const input = open(file);
  const video = await input.getPrimaryVideoTrack();
  if (video) return { width: video.displayWidth, height: video.displayHeight, duration: await input.computeDuration() };
  // Voice-only file: captions first, a video is attached later (portrait 9:16 canvas meanwhile).
  if (!(await input.getPrimaryAudioTrack())) throw new Error('File không có hình hoặc tiếng.');
  return { width: 1080, height: 1920, duration: await input.computeDuration(), audioOnly: true };
}

// Box-average downsampling: cheap anti-aliasing, enough for speech recognition.
function downsample(mono, rate) {
  const ratio = rate / RATE, out = new Float32Array(Math.floor(mono.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += mono[j] || 0;
    out[i] = sum / (b - a);
  }
  return out;
}
function mix(buffer) {
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

/** Returns 16 kHz mono Float32Array. Reads only audio packets, so long videos stay light. */
export async function extractAudio(file, onProgress) {
  if (native) {
    on('listening', p => onProgress?.(p));
    const { path } = await call('listen', { path: await pathOf(file) });
    return new Float32Array(await (await fetch('/files/' + path)).arrayBuffer());
  }
  if (typeof AudioDecoder !== 'undefined') {
    const input = open(file);
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('Video không có âm thanh.');
    if (await track.canDecode()) {
      const duration = await input.computeDuration();
      const rate = track.sampleRate;
      const mono = new Float32Array(Math.ceil(duration * rate) + rate);
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
        const at = Math.max(0, Math.round(timestamp * rate));
        const part = mix(buffer);
        mono.set(part.subarray(0, Math.max(0, mono.length - at)), at);
        onProgress?.(Math.min(1, timestamp / duration));
      }
      return downsample(mono, rate);
    }
  }
  // Fallback: Safari's own decoder (loads the whole file in memory).
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  return downsample(mix(decoded), decoded.sampleRate);
}

/** Small pictures for a timeline as [{ t, url }], about `most` of them. Only takes frames that are stored whole, so it is quick. */
export async function thumbsOf(file, most = 40, signal) {
  if (native) return call('thumbs', { path: await pathOf(file), most });
  const track = await open(file).getPrimaryVideoTrack(), duration = await track.computeDuration(), out = [];
  const packets = new EncodedPacketSink(track), sink = new CanvasSink(track, { width: 66, height: 88, fit: 'cover', poolSize: 1 });
  for (let i = 0; i < most; i++) {
    signal?.throwIfAborted();
    const key = await packets.getKeyPacket(duration * i / most);
    if (!key || key.timestamp === out.at(-1)?.t) continue;
    const found = await sink.getCanvas(key.timestamp);
    if (found) out.push({ t: key.timestamp, url: found.canvas.toDataURL('image/jpeg', 0.7) });
  }
  return out;
}

/** Small pictures at the given times (rising), cropped to the shape of `box` if there is one. */
export async function* framesAt(file, times, box) {
  const track = await open(file).getPrimaryVideoTrack(), high = 512; // px
  const { width, height } = box || { width: track.displayWidth, height: track.displayHeight };
  const sink = new CanvasSink(track, { width: Math.round(high * width / height), height: high, fit: box ? 'cover' : 'fill', poolSize: 1 });
  for await (const wrapped of sink.canvasesAtTimestamps(times)) yield wrapped?.canvas;
}

/** Output size: 'source' or the short side in px (1080/720), never upscaled, always even. */
export function outputSize(width, height, size) {
  const scale = size === 'source' ? 1 : Math.min(1, size / Math.min(width, height));
  const even = v => Math.max(2, Math.round(v * scale / 2) * 2);
  return { width: even(width), height: even(height) };
}

/**
 * Burns the overlay into the video. drawOverlay(ctx, time, w, h, frame) paints captions for `time`; frame is the picture below.
 * Audio is copied as-is when the container allows it. Returns an MP4 Blob.
 * `box` {width, height} crops the picture to fill that size; camera(time) returns how far to zoom into it (1 to 1.4).
 */
export async function exportMp4({ file, size, box, camera, drawOverlay, onProgress, signal }) {
  const input = open(file);
  const track = await input.getPrimaryVideoTrack();
  const { width, height } = box || outputSize(track.displayWidth, track.displayHeight, size);
  // Zooming needs more pixels than the output shows, as far as the file has them.
  const spare = camera ? Math.max(1, Math.min(1.4, track.displayWidth / width, track.displayHeight / height)) : 1, roomy = v => Math.round(v * spare / 2) * 2;
  const frame = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  frame.width = overlay.width = width;
  frame.height = overlay.height = height;
  const ctx = frame.getContext('2d'), octx = overlay.getContext('2d');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input, output,
    video: {
      width: roomy(width), height: roomy(height), fit: box ? 'cover' : 'contain', codec: 'avc', forceTranscode: true, allowTransformationMetadata: false,
      quality: QUALITY_HIGH,
      processedWidth: width, processedHeight: height,
      process: sample => {
        const z = camera ? camera(sample.timestamp) : 1;
        sample.draw(ctx, width * (1 - z) / 2, height * (1 - z) / 2, width * z, height * z);
        octx.clearRect(0, 0, width, height);
        drawOverlay(octx, sample.timestamp, width, height, frame);
        ctx.drawImage(overlay, 0, 0);
        return frame;
      }
    }
  });
  // It counts as valid with the sound alone: a picture the phone would not decode or encode just now is left out without a word.
  const lost = conversion.discardedTracks.filter(t => t.track === track);
  if (!conversion.isValid || lost.length) throw new Error('iPhone không mã hóa được hình của video này: ' + (lost.length ? lost : conversion.discardedTracks).map(t => t.reason).join(', '));
  conversion.onProgress = p => onProgress?.(p);
  const abort = () => conversion.cancel();
  signal?.addEventListener('abort', abort);
  try {
    await conversion.execute();
  } catch (error) {
    if (error instanceof ConversionCanceledError) return null;
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    frame.width = overlay.width = 0; // let iOS reclaim the canvases
  }
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
