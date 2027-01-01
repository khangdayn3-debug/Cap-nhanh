// The timeline on screen. It scrolls under a fixed line, the moment being shown. Tap a piece to choose it, then pull its
// ends or drag it, a picture also up or down to the other row: while the magnet is on, a piece of the main track changes places with the others. Two fingers change the scale.
import { lanes, reach, space, trim, move, slot, reorder, landing, joints, cuts, edges, snap, keyTimes, kindOf } from './timeline.js';
import { haptic } from './lib/core.js';

const TILE = 40, WAVE = { main: '#3fd6ab', voice: '#a7f3e4', music: '#e3d3ff', fx: '#bfe4ff' }, HIGH = { cues: 32, over: 46, main: 60, voice: 36, music: 36, fx: 32, adjust: 30 }, GAP = 10, RULER = 24;
const ROWS = ['main', 'over', 'voice', 'music', 'cues', 'fx', 'adjust']; // from the top
const SIGNS = { // what a row holds, shown beside its start; `off` while all of it is hidden
  off: '<path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 7.4C3.6 9.2 2 12 2 12s3.5 6 10 6a10 10 0 0 0 4-.8"/>',
  over: '<rect x="3" y="3" width="18" height="18" rx="3"/><rect x="11" y="11" width="7" height="7" rx="1.5"/>', cues: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>', voice: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>', fx: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', adjust: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6"/>'
};
const two = n => String(n).padStart(2, '0');
export const PEAKS = 20; // loudness values per second

/** Loudness over time, 0 to 255, for the drawn wave. */
export function peaksOf(samples, rate) {
  const hop = rate / PEAKS, out = new Uint8Array(Math.ceil(samples.length / hop));
  let most = 0.05;
  for (const x of samples) if (Math.abs(x) > most) most = Math.abs(x);
  for (let i = 0; i < out.length; i++) {
    let top = 0;
    for (let k = Math.round(i * hop), end = Math.min(samples.length, Math.round((i + 1) * hop)); k < end; k++) top = Math.max(top, Math.abs(samples[k]));
    out[i] = 255 * top / most;
  }
  return out;
}

/**
 * `state()` gives { edit, cues, length, cover, files: media => ({ name, duration, peaks, thumbs }) }; `player` is moved by scrolling;
 * `setCover()` takes the picture on show for the project;
 * `change(fn)` runs an edit; `chosen()` hears that the selection changed; `cue(i, again)` that a caption was tapped, `again` when it was chosen before;
 * `cross(i)` that the mark between piece i of the main track and the one before it was tapped, `crossed()` tells which one is open;
 * `addSound()` and `addCues()` that the empty track of sounds or of captions was tapped; `climb(sel, t)` moves a picture to the other row, to start at t.
 */
export function makeStrip(box, player, { state, change, chosen, cue, addSound, addCues, climb, cross, crossed, setCover, hideRow }) {
  const rail = box.firstElementChild, make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  let scale = 62, sels = [], many = false, count = 0, dragged = false; // pixels per second; chosen { lane, i }, captions under 'cues'; whether taps add up; captions there were
  const scroller = make('div', 'lanes'), body = scroller.appendChild(make('div', 'body'));
  /** Where the row of clips stands, for the button beside it. */
  function beside() { box.parentElement.style.setProperty('--main', RULER + GAP - scroller.scrollTop + 'px'); box.parentElement.classList.toggle('deep', scroller.scrollTop > 16); }
  scroller.onscroll = beside;
  const at = (lane, i) => sels.findIndex(s => s.lane === lane && s.i === i);
  const pieces = () => sels.filter(s => s.lane !== 'cues');
  const secs = t => t.toFixed(1).replace('.', ',') + ' giây';

  // What did not change since the last drawing is used again, as making it takes long on a phone.
  let kept = new Map(), next = new Map(), tags = new WeakMap(), given = 0;
  const tag = o => { if (!o) return 0; if (!tags.has(o)) tags.set(o, ++given); return tags.get(o); };
  function same(about, make) {
    const key = about.join('|'), el = kept.get(key)?.pop() ?? make();
    if (el.style.translate) el.style.translate = '';
    if (next.has(key)) next.get(key).push(el); else next.set(key, [el]);
    return el;
  }
  const wave = (lane, file, from, to, wide, high) => same(['wave', lane, tag(file.peaks), from, to, wide, high], () => paintWave(WAVE[lane], file.peaks, from, to, wide, high));
  const tiles = (p, file) => same(['tiles', tag(file?.thumbs), p.from, p.to, p.still, scale], () => makeTiles(p, file));
  function paintWave(color, peaks, from, to, wide, high) {
    const c = make('canvas', ''), k = Math.min(1, 4000 / wide), ctx = c.getContext('2d');
    c.width = Math.ceil(wide * k); c.height = high; c.style.cssText = `width:${wide}px;height:${high}px`;
    ctx.fillStyle = color;
    for (let x = 0; x < c.width; x += 3) {
      const a = Math.floor((from + (to - from) * x / c.width) * PEAKS), b = Math.max(a + 1, Math.floor((from + (to - from) * (x + 3) / c.width) * PEAKS));
      let top = 0;
      for (let i = a; i < b; i++) top = Math.max(top, peaks[i] || 0);
      const h = Math.max(1.5, high * top / 255);
      ctx.fillRect(x, high - h, 2, h);
    }
    return c;
  }
  function makeTiles(p, file) {
    const row = make('span', 'tiles'), wide = (p.to - p.from) * scale, step = Math.max(TILE, wide / 120);
    for (let x = 0; file?.thumbs?.length && x < wide; x += step) {
      const t = p.still ? 0 : p.from + x / scale, near = file.thumbs.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), pic = make('i', '');
      pic.style.cssText = `width:${step}px;background-image:url(${near.url})`;
      row.append(pic);
    }
    return row;
  }

  /** Follows a finger from pointerdown, scrolling along at the sides; done(seconds, pixels down) is called once when it lifts. Only `tall` ones go up and down. */
  function drag(e, [least, most], moved, done, tall) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const on = e.currentTarget, x0 = e.clientX, y0 = e.clientY, from = here();
    let d = 0, y = 0, x = x0, turn = 0;
    const go = () => { d = Math.max(least, Math.min(most, (x - x0 + here() - from) / scale)); moved(d, y); };
    const side = () => {
      const { left, right } = box.getBoundingClientRect(), by = Math.min(0, x - left - 36) + Math.max(0, x - right + 36), was = box.scrollLeft;
      if (by && d > least && d < most) { box.scrollLeft += by / 4; if (box.scrollLeft !== was) go(); }
      turn = requestAnimationFrame(side);
    };
    dragged = false;
    player.pause();
    on.setPointerCapture(e.pointerId);
    on.onpointermove = e => {
      x = e.clientX; if (tall) y = e.clientY - y0;
      if (!dragged && Math.abs(x - x0) < 4 && Math.abs(y) < 10) return;
      if (!dragged) { dragged = true; turn = requestAnimationFrame(side); haptic(); }
      go();
    };
    on.onpointerup = on.onpointercancel = e => {
      on.onpointermove = on.onpointerup = on.onpointercancel = null;
      cancelAnimationFrame(turn);
      if (dragged && e.type === 'pointerup' && (d || y)) done(d, y); else if (dragged) draw();
    };
  }

  /** The line that shows what a dragged end has snapped to. */
  const guide = make('i', 'guide');
  let stuck = null; // the mark last snapped to, so that each is felt once
  function guided(mark) { if (mark !== null && mark !== stuck) haptic('select'); stuck = mark; if (mark === null) return guide.remove(); guide.style.left = mark * scale + 'px'; if (!guide.isConnected) rail.append(guide); }

  /** Slopes where music swells and falls, crossed where it blends into the next. */
  function ramps(p, i) {
    const { edit, length } = state(), blend = joints(edit).includes(i) && p.blend, over = Math.max(0, p.at + p.to - p.from - length);
    return [[blend ? 'blend' : 'rise', blend || p.rise, 'left', 0], ['fall', !(joints(edit).includes(i + 1) && edit.music[i + 1].blend) && p.fall, 'right', over]].filter(r => r[1]).map(([name, secs, side, off]) => {
      const el = make('i', 'ramp ' + name);
      el.style.cssText = `${side}:${off * scale}px;width:${Math.min(secs, p.to - p.from - off) * scale}px`;
      return el;
    });
  }
  function piece(lane, p, i, top, file) { // `base`: where the main row stands
    const el = make('button', 'piece ' + lane), wide = (p.to - p.from) * scale, x = p.at * scale, on = at(lane, i) >= 0, sel = { lane, i };
    const name = lane === 'adjust' ? { window: 'Mask', person: 'Người', back: 'Nền' }[kindOf(p.color)] || 'Chỉnh màu' : lane === 'music' || lane === 'fx' ? file?.name || 'Âm thanh' : lane === 'voice' ? 'Giọng nói' : p.still ? 'Ảnh' : p.media ? 'Video ghép' : 'Video';
    el.style.cssText = `left:${x}px;top:${top}px;width:${Math.max(4, wide - 2)}px;height:${HIGH[lane]}px`;
    el.ariaLabel = `${name}, ${secs(p.to - p.from)}`; el.ariaPressed = String(on);
    if (p.nodes?.length) el.classList.add('graded');
    const pic = lane === 'main' || lane === 'over', heard = lane === 'main' && !p.media && !state().edit.voice; // the voice is drawn on the video until it has a track of its own
    if (pic) el.append(tiles(p, file));
    if (heard && file?.peaks) el.append(wave(lane, file, p.from, p.to, Math.max(4, wide - 2), 16));
    else if (!pic && file?.peaks) el.append(wave(lane, file, p.from, p.to, Math.max(4, wide - 2), HIGH[lane] - 12));
    if (lane === 'music') el.append(...ramps(p, i));
    const about = w => [!pic && name, p.nodes?.length && pic && `${p.nodes.length} node`, (on || p.media && pic) && secs(w)].filter(Boolean).join(' · '), label = make('small', '', about(p.to - p.from));
    el.append(label);
    el.classList.toggle('quiet', heard && !!state().edit.mute);
    el.classList.toggle('off', !!p.off);
    el.onclick = () => dragged || tap(sel);
    if (!on) return [el];
    const { edit } = state(), slide = (list, d, y = 0) => { for (const q of list) q.style.translate = `${d * scale}px ${y}px`; };
    const tall = pic && sels.length === 1, down = y => lane === 'over' ? Math.min(0, y) : Math.max(0, y), far = y => tall && Math.abs(down(y)) > HIGH.over * 0.6, land = make('i', 'land');
    /** Shows that the piece goes to the other row, and in the main one between which pieces. */
    const aim = (d, y) => {
      el.classList.toggle('far', far(y));
      if (lane !== 'over' || !far(y)) return land.remove();
      land.style.cssText = `left:${landing(edit, p.at + d, p.to - p.from).at * scale - 3}px;top:${base}px;height:${HIGH.main}px`;
      if (!land.isConnected) body.append(land);
    };
    if (lane !== 'main' || edit.free) {
      el.classList.add('loose');
      el.onpointerdown = e => {
        const all = pieces().filter(s => s.lane !== 'main' || edit.free), rest = all.some(s => s.lane === 'main') ? [] : sels.filter(s => s.lane === 'cues'); // captions get other numbers when the video moves
        const [least, most] = space(edit, all), marks = edges(edit, all, [player.time]), ends = all.flatMap(s => { const q = lanes(edit)[s.lane][s.i]; return [q.at, q.at + q.to - q.from]; });
        let mark = null;
        const hold = d => { const [to, m] = snap(ends, d, marks, 8 / scale), kept = Math.max(least, Math.min(most, to)); mark = kept === to ? m : null; return kept; };
        drag(e, tall ? [-p.at, Math.max(most, state().length - p.at)] : [least, most], (d, y) => { slide(rail.querySelectorAll('.loose, .end'), far(y) ? d : hold(d), tall ? down(y) : 0); guided(far(y) ? null : mark); aim(d, y); },
          (d, y) => { guided(null); if (far(y)) return climb(sel, p.at + d); const by = hold(d); guided(null); if (by) choose([...change(edit => move(edit, all, by)), ...rest]); else draw(); }, tall);
      };
    } else if (edit.main.length > 1) {
      el.classList.add('loose');
      el.onpointerdown = e => {
        const finger = player.time + (e.clientX - box.getBoundingClientRect().left - box.clientWidth / 2) / scale, others = [...rail.querySelectorAll('.piece.main')], ends = lanes(edit).main;
        let to = i;
        drag(e, [-ends[i].at - 1, ends.at(-1).at + 1], (d, y) => {
          to = far(y) ? i : slot(edit, i, finger + d, 24 / scale);
          slide([el, ...rail.querySelectorAll('.end')], d, tall ? down(y) : 0); aim(d, y);
          others.forEach((q, k) => { if (k !== i) slide([q], k > i && k <= to ? p.from - p.to : k < i && k >= to ? p.to - p.from : 0); }); // they make room
        }, (d, y) => far(y) ? climb(sel, p.at + d) : to === i ? draw() : choose(change(edit => reorder(edit, i, to))), tall);
      };
    }
    if (sels.length > 1) return [el];
    const ends = ['left', 'right'].map(side => {
      const h = make('span', 'end ' + side, side === 'left' ? '‹' : '›');
      h.style.cssText = `left:${side === 'left' ? x - 16 : x + wide - 2}px;top:${top}px;height:${HIGH[lane]}px`;
      h.onpointerdown = e => {
        const range = reach(state().edit, sel, side, lane === 'adjust' ? state().length : file?.duration ?? 0), edge = side === 'left' ? p.at : p.at + p.to - p.from, marks = edges(state().edit, [sel], [player.time]);
        const hold = d => { const [to, mark] = snap([edge], d, marks, 8 / scale); if (to < range[0] || to > range[1]) { guided(null); return d; } guided(mark); return to; };
        drag(e, range, raw => {
        const d = hold(raw);
        h.style.translate = d * scale + 'px';
        const now = wide + (side === 'left' ? -d : d) * scale;
        el.style.width = Math.max(4, now - 2) + 'px'; if (side === 'left') el.style.left = x + d * scale + 'px';
        label.textContent = about(now / scale);
        }, raw => { const d = hold(raw); guided(null); choose(change(edit => trim(edit, sel, side, d))); });
      };
      return h;
    });
    return [el, ...ends];
  }

  /** Beside the start of the clips: the picture of the project, taken from what is on show. */
  function cover(url, top) {
    const el = make('button', 'cover');
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>Bìa';
    el.style.cssText = `top:${top}px;height:${HIGH.main}px`;
    if (url) el.style.backgroundImage = `linear-gradient(rgb(0 0 0 / .35), rgb(0 0 0 / .35)), url(${url})`;
    el.ariaLabel = 'Lấy khung hình đang xem làm ảnh bìa';
    el.onclick = () => dragged || setCover();
    return el;
  }
  function sign(lane, top, off) { // beside every other row: its layers off and on
    const el = make('button', 'lane');
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${off ? SIGNS.off : SIGNS[lane]}</svg>`;
    el.style.cssText = `top:${top}px;height:${HIGH[lane]}px`;
    el.ariaLabel = off ? 'Hiện cả hàng' : 'Ẩn cả hàng'; el.ariaPressed = String(off);
    el.onclick = () => dragged || hideRow(lane);
    return el;
  }

  /** Beside the start of the clips: turns the sound of all of them off and on. */
  function hush(off, top) {
    const el = make('button', 'hush');
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z${off ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.5 9a4 4 0 0 1 0 6M18.5 6a8 8 0 0 1 0 12'}"/></svg>${off ? 'Bật' : 'Tắt'} tiếng`;
    el.style.cssText = `top:${top}px;height:${HIGH.main}px`;
    el.ariaPressed = String(!!off);
    el.onclick = () => change(edit => { edit.mute = !edit.mute; });
    return el;
  }

  /** Between two clips: opens the choice of transitions. Left out where it would cover them, or be in the way of the ends of a chosen one. */
  function marks(edit, main, top) {
    const wide = p => (p.to - p.from) * scale;
    return cuts(edit).filter(i => at('main', i) < 0 && at('main', i - 1) < 0 && Math.min(wide(main[i]), wide(main[i - 1])) >= 40).map(i => same(['joint', i, main[i].at, top, scale, main[i].enter?.kind, crossed() === i], () => {
      const el = make('button', 'joint');
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6v12l8-6zM20 6v12l-8-6z"/></svg>';
      el.style.cssText = `left:${main[i].at * scale - 14}px;top:${top + HIGH.main / 2 - 13}px`;
      el.ariaLabel = 'Chuyển cảnh'; el.ariaPressed = String(!!main[i].enter); el.classList.toggle('open', crossed() === i);
      el.onclick = () => dragged || cross(i);
      return el;
    }));
  }

  let base = GAP; // the top of the main row
  /** An empty track that says what can go on it. */
  function blank(text, lane, top, length, act) {
    const add = make('button', 'none');
    add.append(make('span', '', text));
    add.style.cssText = `left:0;width:${Math.max(180, length * scale)}px;top:${top}px;height:${HIGH[lane]}px`;
    add.onclick = () => dragged || act();
    return add;
  }
  /** Leaves in `parent` just these, moving as few as it can. */
  function fill(parent, list) {
    const stay = new Set(list);
    for (const el of [...parent.children]) if (!stay.has(el)) el.remove();
    let place = parent.firstChild;
    for (const el of list) if (el === place) place = el.nextSibling; else parent.insertBefore(el, place);
  }
  function draw() {
    if (!seen()) return;
    obey();
    const { edit, cues, length, files, cover: thumb } = state(), all = lanes(edit), half = box.clientWidth / 2, out = [];
    const left = sels.filter(s => s.lane === 'cues' ? cues.length === count && cues[s.i] : (s.lane !== 'voice' || edit.voice) && all[s.lane][s.i] && !all[s.lane][s.i].gap);
    count = cues.length;
    if (left.length < sels.length) { sels = left; chosen(); }
    rail.style.cssText = `margin-left:${half}px;width:${length * scale + half}px`;
    scroller.style.cssText = `left:${-half}px;width:${length * scale + half * 2}px`;
    const ruler = [];
    const step = [1, 2, 5, 10, 30, 60, 300].find(s => s * scale >= 56) || 600;
    for (let t = 0; t <= length; t += step) {
      ruler.push(same(['tick', t, scale], () => {
        const mark = make('span', 'tick', `${two(Math.floor(t / 60))}:${two(t % 60)}`);
        mark.style.left = t * scale + 'px';
        return mark;
      }));
      if (t + step / 2 <= length) ruler.push(same(['dot', t, scale], () => { const dot = make('span', 'tick', '·'); dot.style.left = (t + step / 2) * scale + 'px'; return dot; }));
    }
    let top = GAP;
    diamonds = [];
    for (const lane of ROWS) {
      const y0 = top;
      if (lane === 'cues') {
        if (!cues.length) out.push(blank('+ Phụ đề', lane, top, length, addCues));
        cues.forEach((c, i) => {
          const text = c.words.map(w => w.text).join(' '), on = at('cues', i) >= 0;
          out.push(same(['cue', i, c.start, c.end, c.words[0].off, on, y0, scale, length, text], () => {
            const el = make('button', 'piece cues', text);
            el.style.cssText = `left:${c.start * scale}px;top:${y0}px;width:${Math.max(3, (Math.min(c.end, length) - c.start) * scale - 2)}px;height:${HIGH.cues}px`;
            el.classList.toggle('off', !!c.words[0].off);
            el.ariaPressed = String(on);
            el.onclick = () => { if (dragged) return; const again = at('cues', i) >= 0 && sels.length === 1; if (!again || many) tap({ lane: 'cues', i }); cue(i, again && !many); };
            return el;
          }));
        });
      } else {
        if (lane === 'music' && !all.music.length) out.push(blank('+ Thêm âm thanh', lane, top, length, addSound));
        else if (lane === 'voice' && !edit.voice || !all[lane].length) continue;
        if (lane === 'main') base = top;
        all[lane].forEach((p, i) => {
          if (p.gap) return;
          const file = lane === 'adjust' ? null : files(p.media), y = y0 + (lane === 'adjust' ? p.row * (HIGH.adjust + GAP) : 0), now = () => piece(lane, p, i, y, file);
          if (at(lane, i) >= 0) out.push(...now());
          else out.push(same(['piece', lane, i, p.at, p.from, p.to, p.media, p.still, p.nodes?.length, lane === 'adjust' && kindOf(p.color), !!p.off, y, base, scale, file?.name, tag(file?.thumbs), tag(file?.peaks), !!edit.voice, edit.mute, lane === 'music' && [length, p.rise, p.fall, p.blend, joints(edit), all.music[i + 1]?.blend].join()], () => now()[0]));
        });
      }
      if (lane === 'main') {
        out.push(cover(thumb, top), hush(edit.mute, top), ...marks(edit, all.main, top));
        const y = top + HIGH.main - 14;
        for (const t of keyTimes(edit)) {
          const on = Math.abs(player.time - t) < 0.1, el = same(['key', t, y, scale], () => {
            const key = make('button', 'diamond');
            key.style.cssText = `left:${t * scale}px;top:${y}px`;
            key.ariaLabel = 'Khung hình chính lúc ' + secs(t);
            key.onclick = () => dragged || player.seek(t);
            return key;
          });
          diamonds.push([el, t]);
          out.push(el);
        }
      } else {
        const held = lane === 'cues' ? cues.map(c => c.words[0]) : all[lane];
        out.push(sign(lane, top, !!held.length && held.every(p => p.off)));
      }
      top += (HIGH[lane] + GAP) * (lane === 'adjust' ? Math.max(...all.adjust.map(p => p.row)) + 1 : 1);
    }
    body.style.cssText = `margin-left:${half}px;height:${top}px`;
    kept = next; next = new Map();
    fill(body, out);
    fill(rail, [...ruler, scroller]);
    beside();
    follow();
  }
  /** Chooses one piece, a list of them, or nothing. */
  function choose(next) { sels = [next ?? []].flat(); chosen(); draw(); }
  function tap(s) {
    const k = at(s.lane, s.i);
    if (many) choose(k < 0 ? [...sels, s] : sels.toSpliced(k, 1)); else choose(k < 0 || sels.length > 1 ? s : null);
  }
  let diamonds = []; // [[button, its second]]
  const light = () => { for (const [el, t] of diamonds) { const on = String(Math.abs(player.time - t) < 0.1); if (el.ariaPressed !== on) el.ariaPressed = on; } };
  /** Keeps the moment being shown under the line. */
  function follow() { if (!seen()) return; obey(); light(); const x = player.time * scale; if (Math.abs(here() - x) > 1) { box.scrollLeft = x; known = here(); } }
  const here = () => Math.max(0, Math.min(box.scrollWidth - box.clientWidth, box.scrollLeft)); // Safari goes past both ends when it bounces: writing back there would jolt it
  let known = 0; // where the strip was last: anywhere else, a finger has moved it, though the event may still be on its way
  let away = true; // a strip that was hidden comes back at its beginning; no finger did that
  function seen() {
    if (!box.clientWidth) { away = true; return false; }
    if (away) { away = false; known = here(); }
    return true;
  }
  function obey() {
    if (!seen()) return;
    if (Math.abs(here() - known) <= 1 || pinch) return;
    known = here();
    if (player.paused) player.seek(known / scale);
  }
  box.onscroll = obey;
  box.addEventListener('pointerdown', () => { dragged = false; player.paused || player.pause(); });
  box.addEventListener('wheel', () => player.paused || player.pause(), { passive: true });

  let pinch = null; // the rail is stretched while two fingers move, and drawn anew when they lift
  const apart = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  box.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { from: apart(e), by: 1 }; }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    pinch.by = Math.max(8 / scale, Math.min(240 / scale, apart(e) / pinch.from));
    rail.style.transformOrigin = player.time * scale + 'px 0'; rail.style.transform = `scaleX(${pinch.by})`;
  }, { passive: false });
  const lift = e => { if (!pinch || e.touches.length > 1) return; scale *= pinch.by; pinch = null; dragged = true; rail.style.transform = ''; draw(); };
  box.addEventListener('touchend', lift); box.addEventListener('touchcancel', lift);
  let wide = 0; // its height follows from what is drawn
  new ResizeObserver(() => { if (box.clientWidth !== wide) { wide = box.clientWidth; draw(); } }).observe(box);

  return {
    draw, follow, choose, tap,
    /** The chosen piece when it is the only thing chosen. */
    get sel() { return sels.length === 1 ? pieces()[0] ?? null : null; },
    get pieces() { return pieces(); },
    get cues() { return sels.filter(s => s.lane === 'cues').map(s => s.i); },
    /** Whether every tap adds to what is chosen. */
    get many() { return many; }, set many(on) { many = on; }
  };
}
