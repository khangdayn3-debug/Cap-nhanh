#if PROBE
// Only in the build that GitHub tries out on a simulated iPhone: whether the page has inside the app what it has in Safari.
import Foundation

func note(_ line: String) {
    let file = URL.documentsDirectory.appending(path: "probe.log"), before = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    try? (before + line + "\n").write(to: file, atomically: true, encoding: .utf8)
}
let probe = """
const out = { secure: isSecureContext, encoder: typeof VideoEncoder, audio: typeof AudioEncoder, lock: 'wakeLock' in navigator, session: 'audioSession' in navigator, agent: navigator.userAgent };
out.share = !!navigator.canShare?.({ files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] });
out.top = getComputedStyle(document.querySelector('#editor')).paddingTop; out.page = document.title + ' ' + innerWidth + 'x' + innerHeight;
const soon = (what, secs) => Promise.race([what, new Promise(r => setTimeout(r, secs * 1000, 'no answer'))]);
out.stored = await soon(new Promise(done => { const r = indexedDB.open('probe', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onerror = () => done(String(r.error));
  r.onsuccess = () => { const t = r.result.transaction('s', 'readwrite'); t.objectStore('s').put(new Blob(['x']), 1); t.oncomplete = () => done(true); t.onerror = t.onabort = () => done(String(t.error)); }; }), 8);
try {
  let bytes = 0; const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 }); c.getContext('2d').fillRect(0, 0, 9, 9);
  const e = new VideoEncoder({ output: p => { bytes += p.byteLength; }, error: x => { out.encodeError = x.message; } });
  e.configure({ codec: 'avc1.640028', width: 1080, height: 1920, bitrate: 8e6, framerate: 30 });
  for (let i = 0; i < 8; i++) { const f = new VideoFrame(c, { timestamp: i * 33333 }); e.encode(f); f.close(); }
  out.flush = await soon(e.flush(), 25) ?? 'done'; out.encoded = bytes;
} catch (x) { out.encodeError = x.message; }
return JSON.stringify(out);
"""
#endif
