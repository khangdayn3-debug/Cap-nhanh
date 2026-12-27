// Writes the picture with the browser's own encoder, for phones that say no when asked whether they can: Safari's answer is
// not to be relied on, so several ways are tried out on a few frames and the first that works is used.
import { EncodedPacket, EncodedVideoPacketSource } from 'mediabunny';

const WAYS = [
  { name: 'B', codec: 'avc', full: 'avc1.424028' }, { name: 'M', codec: 'avc', full: 'avc1.4d0028' }, { name: 'H', codec: 'avc', full: 'avc1.640028' },
  { name: 'V', codec: 'hevc', full: 'hvc1.1.6.L123.B0' },
  { name: 'S', codec: 'avc', full: 'avc1.424028', more: { hardwareAcceleration: 'prefer-software' } }, { name: 'R', codec: 'avc', full: 'avc1.424028', more: { latencyMode: 'realtime' } }
];
const wait = ms => new Promise(r => setTimeout(r, ms));
/** Rejects when `promise` takes longer: a stuck encoder never says so. */
const within = (promise, ms) => Promise.race([promise, wait(ms).then(() => { throw new Error('encoder stuck'); })]);

function start(way, canvas, fps, out) {
  const { width, height } = canvas;
  let failed = null, n = 0;
  const encoder = new VideoEncoder({ output: out, error: e => { failed ||= e; } });
  const check = () => { if (failed) throw new Error(`encoder ${failed.name}: ${failed.message}`); };
  encoder.configure({ codec: way.full, width, height, framerate: fps, bitrate: Math.round(8e6 * width * height / (1080 * 1920)), ...way.more });
  return {
    async add(t, secs) {
      check();
      const picture = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: Math.round(secs * 1e6) });
      encoder.encode(picture, { keyFrame: n++ % (fps * 2) === 0 });
      picture.close();
      for (const since = performance.now(); encoder.encodeQueueSize > 4 && !failed; await wait(2)) if (performance.now() - since > 8000) throw new Error('encoder stuck');
    },
    async flush(ms) { check(); await within(encoder.flush(), ms).catch(e => { check(); throw e; }); check(); },
    stop() { if (encoder.state !== 'closed') encoder.close(); }
  };
}

/** The first way that really writes frames of this size, or null; what went wrong is then added to `log`. */
export async function pick(width, height, log) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), ctx = canvas.getContext('2d'), wrong = new Map(), note = (name, what) => wrong.set(what, (wrong.get(what) || '') + name); // the same trouble is told once
  try {
    for (const way of WAYS) {
      let n = 0, film = null;
      try {
        film = start(way, canvas, 30, () => { n++; });
        for (let i = 0; i < 8; i++) { ctx.fillStyle = `hsl(${i * 40} 60% 50%)`; ctx.fillRect(0, 0, width, height); await within(film.add(i / 30, 1 / 30), 2500); }
        await film.flush(2500);
        if (n >= 6) return way;
        note(way.name, `${n}/8`);
      } catch (e) { note(way.name, e.message.replace(/^encoder /, '').slice(0, 60)); } finally { film?.stop(); }
    }
    log.push(width + ': ' + [...wrong].map(([what, names]) => names + ' ' + what).join(', '));
    return null;
  } finally { canvas.width = 0; }
}

/** Takes the place of mediabunny's CanvasSource: `track` goes into the output, the frames are those of `canvas`. */
export function filmOf(way, canvas, fps) {
  const track = new EncodedVideoPacketSource(way.codec);
  let last = Promise.resolve(), broken = null;
  const film = start(way, canvas, fps, (chunk, meta) => { const packet = EncodedPacket.fromEncodedChunk(chunk); last = last.then(() => track.add(packet, meta)).catch(e => { broken ||= e; }); });
  return {
    track,
    async add(t, secs) { if (broken) throw broken; await film.add(t, secs); },
    async close() { await film.flush(20000); await last; if (broken) throw broken; track.close(); },
    stop: film.stop
  };
}
