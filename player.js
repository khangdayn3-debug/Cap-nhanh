// The preview. A video that was not edited plays as it always did, with its own sound. An edited one follows the clock of
// the mixed sound, and two muted <video>s take turns: one shows the current shot while the other waits at the start of the next.
import { mix } from './mixer.js';
import { KINDS, crossing, css } from './transitions.js';

/** `video` is the element already on the page. `on`: { play, pause, draw, ready, error(media) }. */
export function makePlayer(video, fileOf, on) {
  const urls = new Map(), slots = [video, video.cloneNode()].map((v, n) => {
    if (n) { v.removeAttribute('id'); video.after(v); }
    const img = document.createElement('img');
    img.alt = ''; v.after(img);
    return { video: v, img, shot: null, goal: null };
  });
  let shots = [], sounds = [], length = 0, plain = true, now = 0, playing = null, front = slots[0];
  let audio = null, dressed = false;

  const urlOf = media => { if (!urls.has(media)) urls.set(media, URL.createObjectURL(fileOf(media))); return urls.get(media); };
  const element = s => s.shot?.still ? s.img : s.video;
  const loaded = s => s.shot?.still ? s.img.complete && s.img.naturalWidth > 0 : s.video.readyState > 1 && !s.video.seeking;
  /** Seeking is slow on a phone: while it is busy only the latest wish is kept. */
  function aim(s, t) {
    if (s.video.readyState && !s.video.seeking) { s.goal = null; if (Math.abs(s.video.currentTime - t) > 0.005) s.video.currentTime = t; } else s.goal = t;
  }
  function give(s, shot) {
    if (s.shot === shot) return;
    s.shot = shot;
    const el = element(s), url = urlOf(shot.media);
    if (el.src !== url) { el.src = url; if (el === s.video) el.load(); }
    if (el === s.video) { s.video.pause(); s.video.playbackRate = 1; s.fixed = 0; aim(s, shot.from); }
  }
  function reveal(s) {
    front = s;
    for (const o of slots) for (const el of [o.video, o.img]) el.style.opacity = o === s && el === element(o) ? 1 : 0;
    if (!dressed) return;
    dressed = false;
    video.parentElement.style.background = '';
    for (const o of slots) for (const el of [o.video, o.img]) el.style.transform = el.style.clipPath = el.style.zIndex = '';
  }
  /** Shows both pictures at a moment of a transition; `s` is the one that is playing. */
  function dress(s, other, { kind, x, late }) {
    const { look, behind = '', over = 'b' } = KINDS[kind], now = look(x);
    front = s; dressed = true;
    video.parentElement.style.background = behind;
    for (const [o, side] of [[late ? other : s, 'a'], [late ? s : other, 'b']]) for (const el of [o.video, o.img]) {
      const l = el === element(o) && now[side];
      if (!l) { el.style.opacity = 0; continue; }
      const { opacity, transform, clipPath } = css(l);
      Object.assign(el.style, { opacity, clipPath, transform: transform + ' scale(var(--zoom, 1))', zIndex: side === over ? 1 : 0 });
    }
  }
  /** Has a video stand still at t of its file. */
  function hold(s, t) {
    if (s.shot.still) return;
    if (!s.video.paused) s.video.pause();
    if (Math.abs(s.video.currentTime - t) > (playing ? 0.2 : 0.03) && s.goal === null && !s.video.seeking) aim(s, t);
  }
  const time = () => plain ? (video.paused ? now : video.currentTime) : playing ? Math.min(length, playing.from + Math.max(0, audio.currentTime - playing.at - (audio.outputLatency || 0))) : now;

  /** Puts the shot of this moment on screen, and the next one behind it. */
  function show(t) {
    const i = Math.max(0, shots.findLastIndex(s => t >= s.start - 1e-6)), shot = shots[i], next = shots[i + 1];
    if (!shot) return;
    const s = slots[i % 2], other = slots[(i + 1) % 2], cross = crossing(shots, i, t), mate = cross && (cross.late ? shots[i - 1] : next);
    if (shot.gap) reveal(null);
    else {
      give(s, shot);
      const want = Math.min(shot.from + t - shot.start, shot.from + shot.end - shot.start - 0.02);
      if (!shot.still && !playing) aim(s, want);
      if (!shot.still && playing) {
        if (s.video.paused) { if (Math.abs(want - s.video.currentTime) > 0.1) aim(s, want); s.video.play().catch(() => {}); }
        else if (loaded(s)) {
          const late = want - s.video.currentTime;
          if (Math.abs(late) > 0.35 && performance.now() - s.fixed > 1000) { s.fixed = performance.now(); aim(s, want + 0.1); }
          const rate = Math.abs(late) > 0.08 ? late > 0 ? 1.15 : 0.87 : Math.abs(late) < 0.03 ? 1 : s.video.playbackRate;
          if (s.video.playbackRate !== rate) s.video.playbackRate = rate;
        }
      }
      if (mate && other === front && other.shot !== mate && loaded(s)) reveal(s); // lets go of the other one, which is needed
      if (mate && (other !== front || other.shot === mate)) {
        give(other, mate);
        if (loaded(s)) hold(other, cross.late ? mate.from + mate.end - mate.start - 0.02 : mate.from);
      }
      if (loaded(s) || !front) if (mate && other.shot === mate && loaded(other)) dress(s, other, cross); else reveal(s); // until it is, the shot before stays
    }
    if (!mate && next && !next.gap && other !== front) { give(other, next); if (next.enter && loaded(s)) hold(other, next.from); } // while it is still on screen it must not jump
    if (loaded(s) && !other.video.paused) other.video.pause();
  }

  async function sing(mine) {
    const pieces = mix(sounds, mine.from, length, fileOf);
    try {
      let to = 0, first = true;
      for await (const buffer of pieces) {
        if (playing !== mine) return;
        if (first) { mine.at = audio.currentTime + 0.06; first = false; }
        const node = audio.createBufferSource(), when = mine.at + to, late = Math.max(0, audio.currentTime - when);
        node.buffer = buffer; node.connect(audio.destination);
        if (late < buffer.duration) { node.start(when + late, late); mine.nodes.add(node); node.onended = () => mine.nodes.delete(node); }
        to += buffer.duration;
        while (playing === mine && mine.at + to - audio.currentTime > 1.5) await new Promise(r => setTimeout(r, 150));
      }
    } catch (e) { if (playing === mine) { pause(); on.error(null, e); } }
  }
  function tick(mine) {
    if (playing !== mine) return;
    const t = time();
    show(t);
    on.draw();
    if (t >= length - 0.01) pause(); else requestAnimationFrame(() => tick(mine));
  }
  function play() {
    if (plain) return video.play();
    if (playing) return;
    if (now >= length - 0.05) now = 0;
    if (!audio) {
      audio = new AudioContext({ latencyHint: 'playback' });
      try { navigator.audioSession.type = 'playback'; } catch { /* not Safari: nothing to set */ } // otherwise the silent switch of an iPhone mutes it
    }
    audio.resume();
    const mine = playing = { from: now, at: Infinity, nodes: new Set() }; // the clock starts with the first piece of sound
    on.play();
    sing(mine);
    for (const { video: v } of slots) if (v.getAttribute('src')) { v.play().catch(() => {}); v.pause(); } // allowed by this tap: in Low Power Mode an iPhone refuses to start a video later on
    tick(mine);
  }
  function pause() {
    if (plain) return video.pause();
    if (!playing) return;
    now = time();
    for (const n of playing.nodes) n.stop();
    playing = null;
    for (const s of slots) { s.video.pause(); s.video.playbackRate = 1; }
    show(now);
    on.pause();
  }
  function seek(t) {
    if (playing) pause();
    now = Math.max(0, Math.min(length, t));
    if (plain) aim(slots[0], now); else show(now);
    on.draw();
  }

  slots.forEach((s, n) => {
    const v = s.video;
    v.onplay = () => { if (plain && !n) { const loop = () => { on.draw(); if (!v.paused) requestAnimationFrame(loop); }; on.play(); loop(); } };
    v.onpause = () => { if (plain && !n) { now = v.currentTime; on.pause(); } };
    v.onloadedmetadata = v.onseeked = () => {
      if (s.goal !== null) return aim(s, s.goal);
      if (plain && !n && v.paused && Math.abs(v.currentTime - now) > 0.05) now = v.currentTime;
      if (!plain && !playing) show(now);
      on.draw();
    };
    v.onloadeddata = () => { if (!plain && !playing) show(now); on.draw(); on.ready(); };
    v.onerror = () => v.getAttribute('src') && on.error(plain ? undefined : s.shot?.media);
    s.img.onload = () => { if (!plain && !playing) show(now); on.draw(); };
    s.img.onerror = () => s.img.getAttribute('src') && on.error(s.shot?.media);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });

  return {
    get time() { return time(); },
    get paused() { return plain ? video.paused : !playing; },
    get length() { return length; },
    /** The picture on screen, to draw from; null while there is none. */
    get picture() { return front && loaded(front) ? element(front) : null; },
    play, pause, seek,
    /** Takes over an edit; goes on playing if it was. `simple`: the video as it is, with its own sound. */
    load(edit, simple) {
      const was = !this.paused, t = time();
      if (was) pause();
      ({ shots, sounds, length } = edit);
      plain = simple;
      now = Math.min(t, length);
      for (const s of slots) s.shot = null;
      for (const s of slots) s.video.muted = !plain;
      if (plain) {
        give(slots[0], shots[0]); slots[1].video.pause();
        reveal(slots[0]);
        aim(slots[0], now);
      } else show(now);
      if (was) play();
    },
    /** Forgets the files: another project, or a file that was read anew. */
    reset() {
      if (!this.paused) pause();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      for (const s of slots) { s.shot = s.goal = null; for (const el of [s.video, s.img]) el.removeAttribute('src'); s.video.load(); } // load: only then a phone gives its decoder free
    }
  };
}
