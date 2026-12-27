// Mixes the voice and the music, a piece at a time so that long videos stay light. The preview plays and the export
// writes the same pieces, so both sound alike.
import { Input, BlobSource, ALL_FORMATS, AudioBufferSink } from 'mediabunny';

export const HZ = 48000;
const PIECE = HZ / 2, FADE = 0.005; // samples per piece; seconds of fade at every cut, against clicks
const whole = new WeakMap(); // files only Safari's own decoder can read, decoded at once

/** Reads the sound of a file from one moment to another as { buffer, timestamp }, or null when it has none. */
async function reader(file) {
  const track = await new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryAudioTrack();
  if (!track) return null;
  if (typeof AudioDecoder !== 'undefined' && await track.canDecode()) return (from, to) => new AudioBufferSink(track).buffers(from, to);
  if (!whole.has(file)) whole.set(file, file.arrayBuffer().then(data => new OfflineAudioContext(1, 1, HZ).decodeAudioData(data)));
  const buffer = await whole.get(file);
  return async function* () { yield { buffer, timestamp: 0 }; };
}

/** Value between samples b and c, `f` of the way. */
const between = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));

const swell = x => x >= 1 ? 1 : Math.sin(Math.max(0, x) * Math.PI / 2); // two sounds that blend stay equally loud together
/** One sound of the timeline, added to the mix piece by piece. */
function voice(sound, read) {
  let parts = [], source = null, done = false;
  const { start, end, loud, rise = 0, fall = 0 } = sound, full = start + Math.max(FADE, rise), ebb = end - Math.max(FADE, fall);
  const at = t => loud * Math.max(0, Math.min(1, (t - start) / FADE, (end - t) / FADE)) * (rise ? swell((t - start) / rise) : 1) * (fall ? swell((end - t) / fall) : 1);
  return {
    async add(out, now) { // out: left and right; now: the time of their first sample
      const n = out[0].length, first = Math.max(0, Math.ceil((start - now) * HZ)), last = Math.min(n, Math.ceil((end - now) * HZ));
      if (last <= first) return;
      const shift = sound.from - start + now, a = shift + first / HZ, b = shift + last / HZ; // in the time of the file
      source ||= read(Math.max(0, a - 0.01), sound.from + end - start + 0.01)[Symbol.asyncIterator]();
      while (!done && !(parts.length && parts.at(-1).timestamp + parts.at(-1).buffer.duration > b + 0.001)) {
        const next = await source.next();
        if (next.done) done = true; else parts.push(next.value);
      }
      parts = parts.filter(p => p.timestamp + p.buffer.duration > a - 0.01);
      if (!parts.length) return;
      const rate = parts[0].buffer.sampleRate, base = Math.floor(a * rate) - 1, size = Math.ceil(b * rate) + 3 - base;
      for (let side = 0; side < 2; side++) {
        const flat = new Float32Array(size);
        for (const { buffer, timestamp } of parts) {
          const data = buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1)), to = Math.round(timestamp * rate) - base;
          const cut = data.subarray(Math.max(0, -to), Math.max(0, size - to));
          if (cut.length) flat.set(cut, Math.max(0, to));
        }
        for (let i = first; i < last; i++) {
          const t = now + i / HZ, x = Math.max(1, (shift + i / HZ) * rate - base), k = Math.floor(x + 1e-6);
          out[side][i] += (t >= full && t <= ebb ? loud : at(t)) * between(flat[k - 1], flat[k], flat[k + 1], flat[k + 2], Math.max(0, x - k));
        }
      }
    },
    close: () => source?.return?.()
  };
}

/** Yields the mix from `from` to `to` seconds as stereo AudioBuffers. `fileOf` finds the file of a sound. */
export async function* mix(sounds, from, to, fileOf) {
  const readers = new Map(), voices = [];
  try {
    for (const s of sounds) {
      if (s.end <= from) continue;
      if (!readers.has(s.media)) readers.set(s.media, await reader(fileOf(s.media)));
      if (readers.get(s.media)) voices.push(voice(s, readers.get(s.media)));
    }
    const total = Math.round((to - from) * HZ);
    for (let done = 0; done < total; done += PIECE) {
      const out = [0, 1].map(() => new Float32Array(Math.min(PIECE, total - done)));
      for (const v of voices) await v.add(out, from + done / HZ);
      const buffer = new AudioBuffer({ numberOfChannels: 2, length: out[0].length, sampleRate: HZ });
      out.forEach((data, side) => { for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, data[i])); buffer.copyToChannel(data, side); });
      yield buffer;
    }
  } finally { for (const v of voices) v.close(); }
}
