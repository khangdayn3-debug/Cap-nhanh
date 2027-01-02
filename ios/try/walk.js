// One walk through the app, the same on the simulated iPhone and in a browser: open, play, cut, transitions, a photo, loudness, export, open again.
globalThis.walk = async (say, shot, reload) => {
  const $ = s => document.querySelector(s), nap = ms => new Promise(r => setTimeout(r, ms));
  const till = async (what, test, secs = 120) => { for (const end = performance.now() + secs * 1000; performance.now() < end; await nap(100)) { const v = test(); if (v) return v; } throw new Error('waited in vain for ' + what + ', status: ' + $('#status-text').textContent + $('#home-error').textContent); };
  const rest = async () => { // until the transition has played; one that hangs is told, and the walk goes on
    const began = performance.now(), from = $('#time').textContent, still = () => $('#play').ariaLabel === 'Phát';
    while (!still() && performance.now() - began < 40000) await nap(100);
    say(`transition ${still() ? 'played' : 'HANGS'} from ${from} to ${$('#time').textContent} after ${Math.round(performance.now() - began)} ms`);
    if (!still()) $('#play').click();
    $('#cross-done').click(); await nap(300);
  };
  const clock = () => { const [m, s, d = 0] = $('#time').textContent.split(/[:,]/); return m * 60 + +s + d / 10; };
  const go = async t => { await till('second ' + t, () => { $('#strip').scrollLeft = t * 62; return Math.abs(clock() - t) < 0.11; }); await nap(500); }, kind = n => [...document.querySelectorAll('#cross-kinds button')].find(b => b.textContent.includes(n)).click();
  const pieces = () => ['main', 'fx'].map(l => l + ' ' + [...document.querySelectorAll('.piece.' + l)].map(e => (parseFloat(e.style.left) / 62).toFixed(2) + '+' + (parseFloat(e.style.width) / 62).toFixed(2)).join(' ')).join(' | ');
  const held = () => { $('#grade-tool').click(); $('[data-grade=ai]').click(); $('#ai-json').value = '{"pro":{"ev":0,"kel":0},"basic":{"contrast":0},"pro_hsl":{"orange":{"sat":0}}}'; $('#ai-check').click(); const said = [...document.querySelectorAll('#ai-out .turns output')].map(o => o.textContent).join(', '); $('[data-grade=adjust]').click(); $('#grade-done').click(); return said; }; // the advised dials as they are now
  const second = sessionStorage.again;
  if (second) {
    const row = await till('the saved project', () => $('#projects .open'));
    say('saved: ' + row.textContent + ' picture ' + !!row.querySelector('img'));
    row.click();
    await till('the project', () => !$('#editor').hidden && document.querySelectorAll('.cue').length); await nap(2500);
    $('[data-tab=cut]').click(); await nap(1500);
    say('opened again: ' + pieces() + ' ' + $('#total').textContent + ' thumbs ' + document.querySelectorAll('.tiles i').length); await shot('again');
    if (globalThis.webkit?.messageHandlers?.core) { await go(13); say('advice after opening again: ' + held() + '; ' + await cells()); }
    return true;
  }
  say(JSON.stringify({ secure: isSecureContext, page: innerWidth + 'x' + innerHeight, top: getComputedStyle($('#editor')).paddingTop }));
  await nap(800); await shot('home');
  $('#pick').click();
  await till('the video', () => !$('#editor').hidden && $('#strip .none')); await nap(1500); await shot('imported');
  $('[data-group=text]').click(); $('#make-cues').click(); await nap(600); await shot('speech');
  let t0 = performance.now(); $('#speech-go').click(); $('#unpick').click();
  await till('captions', () => $('.cue')); say('captions after ' + Math.round(performance.now() - t0) + ' ms, ' + document.querySelectorAll('.cue').length);
  await nap(2500);
  const at = () => +$('#seek').value * parseFloat($('#total').textContent.split(':')[1]);
  let frames = 0, on = true; const count = () => { frames++; on && requestAnimationFrame(count); };
  $('#play').click(); await nap(1500); const a = at(), b = performance.now(); requestAnimationFrame(count); await nap(3000); on = false;
  say(`played ${(at() - a).toFixed(2)} s in ${((performance.now() - b) / 1000).toFixed(2)} s, page ${Math.round(frames / 3)} fps`);
  $('#play').click(); await nap(1200); say('stopped at ' + at().toFixed(2)); await shot('played');
  if (globalThis.webkit?.messageHandlers?.core && location.protocol === 'capnhanh:') { await shot('away'); await nap(12000); await shot('back'); } // the phone goes to another app and returns
  $('[data-tab=cut]').click(); await nap(600); await go(4); $('#cut').click(); await nap(500); $('#unpick').click(); await nap(400);
  $('.joint').click(); await nap(400); kind('Glitch'); await nap(300); await rest();
  await go(4.1); await nap(700); await shot('push');
  await go(11.5); $('#add-picture').click(); (await till('the question', () => $('#where').open && $('#where button[value=main]'))).click(); await nap(1500); $('#unpick').click(); await nap(400);
  document.querySelectorAll('.joint')[1].click(); await nap(400); kind('Click'); await nap(300); await rest();
  for (const [t, n] of [[1.5, 'Slide'], [7, 'Flash']]) { await go(t); $('#cut').click(); await nap(500); $('#unpick').click(); await nap(400); $('#cross-tool').click(); await nap(400); kind(n); await nap(300); await rest(); }
  const loud = $('#loud-voice'); loud.value = 150; for (const e of ['input', 'change']) loud.dispatchEvent(new Event(e)); await nap(600);
  $('[data-tab=style]').click(); await nap(300); $('#sfx').click(); await nap(1500);
  $('[data-tab=cut]').click(); await nap(800); say(pieces() + ' ' + $('#total').textContent); await go(13); await shot('photo');
  if (globalThis.webkit?.messageHandlers?.core) { // a sound from the phone: in the test build the sample video, of which only the sound is taken
    $('#add-music').click(); await nap(400); $('#add-sound').click();
    await till('the sound', () => !$('#add-sound').disabled);
    say('sound added: ' + ($('#shelf b')?.textContent || 'NO') + ' ' + $('#sound-note').textContent); await shot('sounds'); $('#sounds').close(); await nap(300);
  }
  await tints(say, shot, go, nap);
  // a keyframe and back again, then the other shapes and the screen without bars
  const total = $('#total').textContent, dots = () => document.querySelectorAll('.diamond').length;
  await go(2); $('#key-add').click(); await nap(300); await go(4); $('#key-add').click(); await nap(300);
  const size = $('#zoom-size'); size.value = 180; for (const e of ['input', 'change']) size.dispatchEvent(new Event(e)); await nap(900);
  say(`keyframes ${dots()}, zoom ${size.value}`); await shot('keys'); $('#zoom-done').click();
  for (let i = 0; i < 5 && dots(); i++) { $('#undo').click(); await nap(500); }
  say(`after undo: keyframes ${dots()}, length ${$('#total').textContent === total ? 'kept' : 'CHANGED'}`);
  document.querySelector('[data-group=ratio]').click(); $('[data-shape="1:1"]').click(); await nap(900); say(`1:1 frame ${$('#frame').offsetWidth}x${$('#frame').offsetHeight}`); await shot('square');
  $('[data-shape=source]').click(); $('#unpick').click(); await nap(600);
  $('#full').click(); await nap(900); await shot('full'); $('#full').click(); await nap(600);
  $('#res').click(); await nap(300);
  if ($('#size').open) { say([...document.querySelectorAll('#size small')].map(s => s.textContent).join(' / ')); await shot('size'); $('#size [value="1080"]').click(); await nap(300); }
  if (globalThis.webkit?.messageHandlers?.core) { await go(13); say('advice before the export: ' + held() + '; ' + await cells()); }
  t0 = performance.now(); $('#export').click(); const seen = [];
  const said = await till('the export', () => { const s = $('#status-text').textContent; if (s !== seen.at(-1)) seen.push(s); return /^(Xong|Xuất lỗi)/.test(s) && s; }, 420); // a simulated phone has no chip for 10-bit video
  say(said + ' after ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s; ' + seen.slice(0, 3).join(' / ')); await shot('done');
  if (!reload) return true;
  if ($('#other').textContent) { $('#action').click(); await nap(1500); say($('#status-text').textContent); }
  $('#back').click(); await nap(1000); sessionStorage.again = 1; reload();
  return false;
};

/** The mean colours of nine parts of the picture on show, to be held against those of the finished video. */
const cells = async url => {
  const img = new Image(); img.src = url || JSON.parse(await webkit.messageHandlers.core.postMessage({ what: 'grab', json: '{"w":300,"step":1}' })); await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'); x.drawImage(img, 0, 0);
  return 'cells ' + [0, 1, 2].flatMap(j => [0, 1, 2].map(i => { const d = x.getImageData(Math.round(i * w / 3), Math.round(j * h / 3), Math.floor(w / 3), Math.floor(h / 3)).data, s = [0, 0, 0]; for (let p = 0; p < d.length; p += 4) for (let k = 0; k < 3; k++) s[k] += d[p + k]; return s.map(v => (v / (d.length / 4)).toFixed(1)).join(' '); })).join(' | ');
};
/** Every colour effect on the photo of a person, side by side on one picture. */
const tints = async (say, shot, go, nap) => {
  const $ = s => document.querySelector(s), grab = async () => JSON.parse(await webkit.messageHandlers.core.postMessage({ what: 'grab', json: '{"w":300}' }));
  if (!globalThis.webkit?.messageHandlers?.core) return;
  await go(13); $('#grade-tool').click(); await nap(300); await shot('adjust'); $('[data-grade=filter]').click(); await nap(300); await shot('filter'); $('[data-grade=adjust]').click();
  const turn = (e, v) => { e.value = v; for (const k of ['input', 'change']) e.dispatchEvent(new Event(k)); }, open = k => $(`[data-control=${k}]`).click();
  const put = async (k, v) => { open(k); await nap(50); const i = $('#grade-value input'); turn(i, i.min < 0 ? v / 2 : v); await nap(50); }, chip = async text => { [...document.querySelectorAll('#grade-extra button')].find(b => b.textContent === text).click(); await nap(100); };
  const touch = async (x, y) => { const r = $('#frame').getBoundingClientRect(); $('#overlay').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); await nap(500); };
  // masks and the person have panels of their own
  const own = async tool => { $('#grade-done').click(); $(tool).click(); await nap(150); };
  const back = async () => { if (!$('#grade').hasAttribute('data-own')) return; $('#grade-drop').click(); await nap(200); await own('#grade-tool'); };
  const all = [['goc', () => {}], ['glow', () => put('glow', 100)], ['halation', () => put('halation', 100)], ['suong', () => put('mist', 100)], ['da', () => put('skin', 100)], ['vien', () => put('fringe', 100)], ['tuoi', () => put('vibrance', 100)],
    ['nen den trang', async () => { await own('#part-tool'); await chip('Nền'); await put('satur', -100); await put('bright', -50); }], ['nen nhoe', async () => { await own('#part-tool'); await chip('Nền'); await put('blur', 60); }],
    ['nguoi', async () => { await own('#part-tool'); await chip('Người'); await chip('Xem vùng được chỉnh'); }], ['tron', async () => { await own('#mask-tool'); await chip('Tròn'); await chip('Chỉnh bên ngoài'); await put('bright', -80); }],
    ['dai', async () => { await own('#mask-tool'); await chip('Dải chuyển'); await put('temp', -100); await put('bright', -60); }], ['hut', async () => { open('key'); await chip('Hút màu'); await touch(0.35, 0.8); for (let i = 0; i < 50 && !$('.swatch'); i++) await nap(200); say('picked ' + $('.swatch')?.style.background); await put('satur', -100); }],
    ['duong', async () => { // a line drawn across the picture, then one of its points dragged
      await own('#mask-tool'); await chip('Đường vẽ');
      $('#frame').setPointerCapture = () => {}; // a made-up finger cannot be captured
      const swipe = async points => { const r = $('#frame').getBoundingClientRect(); for (const [i, [x, y]] of [...points, points.at(-1)].entries()) { $('#overlay').dispatchEvent(new PointerEvent(!i ? 'pointerdown' : i === points.length ? 'pointerup' : 'pointermove', { bubbles: true, pointerId: 1, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); await nap(30); } };
      await swipe([[0.05, 0.65], [0.3, 0.55], [0.5, 0.52], [0.7, 0.55], [0.95, 0.65]]); await put('bright', -80);
      open('window'); await swipe([[0.5, 0.52], [0.5, 0.45], [0.5, 0.4]]); await chip('Cong'); await nap(300); await shot('mask');
      say(`drawn mask: ${[...document.querySelectorAll('#grade-extra .hint')].some(h => h.textContent.startsWith('Kéo điểm')) ? 'a line' : 'NOTHING'}`); await chip('Đảo vùng'); await chip('Đảo vùng');
    }]];
  const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 2130 }), ctx = c.getContext('2d');
  for (const [i, [name, act]] of all.entries()) {
    try { $('#grade-reset').click(); await nap(150); await act(); await nap(900); } catch (e) { say(`tint ${name}: ${e.message}`); }
    const img = new Image(); img.src = await grab(); await img.decode();
    ctx.drawImage(img, i % 4 * 300, Math.floor(i / 4) * 533, 300, 533); ctx.font = '30px sans-serif'; ctx.fillStyle = '#ff0'; ctx.fillText(name, i % 4 * 300 + 6, Math.floor(i / 4) * 533 + 32);
    await back(); // the layer of a mask or of the person goes, and with it the showing
  }
  await put('satur', -100); await nap(900); // the masks are gone by now: something to take away
  const pale = await grab(); $('#bare').click(); await nap(900);
  const bare = await grab(); $('#bare').click(); await nap(900);
  say(`without colours: ${bare !== pale ? 'another picture' : 'THE SAME'}, back again: ${await grab() === pale ? 'yes' : 'NO'}`);
  $('#grade-reset').click(); await nap(200); await own('#mask-tool'); await chip('Tròn');
  const chase = [...document.querySelectorAll('#grade-extra button')].find(b => b.textContent === 'Bám theo'); chase.click();
  for (let i = 0; i < 900 && !document.querySelector('#grade-extra .hint')?.textContent.includes('chạy theo'); i++) await nap(200);
  say('following: ' + document.querySelector('#grade-extra .hint')?.textContent + ' ' + $('#chase')?.textContent + ' ' + $('#status-text').textContent);
  await shot('panel');
  const layers = () => document.querySelectorAll('.piece.adjust').length, before = layers();
  $('#grade-drop').click(); await nap(300); say(`layers ${before}, after deleting ${layers()}`);
  await own('#part-tool'); await chip('Nền'); await shot('ground'); await back(); $('#grade-reset').click(); await nap(700);
  const flat = await grab(), pick = async v => { $('#lut').value = v; $('#lut').dispatchEvent(new Event('change')); await nap(900); return grab(); };
  await pick('delog:'); // on a photo it does nothing: only recordings can be log
  open('log'); await nap(100); say(`delog: ${$('#lut').selectedOptions[0].text}, dials ${document.querySelectorAll('#grade-extra input[type=range]').length}, off again: ${await pick('') === flat ? 'as before' : 'NOT as before'}`); await pick('delog:'); await shot('log'); await pick('');
  { // the colours of a picture: a warm, dark one made here
    const p = Object.assign(document.createElement('canvas'), { width: 300, height: 400 }), x = p.getContext('2d'), sky = x.createLinearGradient(0, 0, 0, 400); sky.addColorStop(0, '#275a7f'); sky.addColorStop(0.5, '#d6d4bc'); sky.addColorStop(0.7, '#be916b'); sky.addColorStop(1, '#2a1c14'); x.fillStyle = sky; x.fillRect(0, 0, 300, 400);
    const d = new DataTransfer(); d.items.add(new File([await new Promise(r => p.toBlob(r))], 'mau.png', { type: 'image/png' })); $('#lut-picture').files = d.files; $('#lut-picture').dispatchEvent(new Event('change'));
    for (let i = 0; i < 40 && !$('#lut').value; i++) await nap(250);
    await nap(900); say(`like a picture: ${$('#lut').value || 'NOTHING'}, ${await grab() === flat ? 'THE SAME' : 'another picture'}, ${$('#lut-note').textContent}${$('#status-text').textContent}`); $('[data-grade=filter]').click(); await shot('like'); $('[data-grade=adjust]').click();
  }
  { // the engine of light: a dial changes the picture, back at rest it is the same; the scope reads it
    $('#grade-reset').click(); await nap(900);
    const still = await grab(), part = n => document.querySelectorAll('#pro .groups button')[n].click(), dial = async v => { turn($('#pro input[type=range]'), v); await nap(900); return grab(); };
    $('[data-grade=pro]').click(); await nap(200); const lit = await dial(1.5); await shot('pro');
    say(`a stop and a half: ${lit === still ? 'THE SAME' : 'another picture'}, back at rest: ${await dial(0) === still ? 'as before' : 'NOT as before'}`);
    part(4); await nap(100); [...document.querySelectorAll('#pro button')].find(b => b.textContent === 'ACES 2.0').click(); await nap(900); say(`ACES 2.0: ${await grab() === still ? 'THE SAME' : 'another picture'}`); $('#grade-reset').click(); await nap(300);
    part(6); await nap(1800); const c = $('#pro canvas.scope'), d = c?.width && c.getContext('2d').getImageData(0, 0, c.width, c.height).data; say(`scope: ${d ? new Set(d).size : 0} shades`); await shot('scope'); $('[data-grade=adjust]').click(); await nap(200);
  }
  $('#grade-done').click(); document.querySelector('#tools [data-presets]').click(); await nap(300); await shot('preset'); $('#presets-close').click(); $('#grade-tool').click(); await nap(200);
  c.style.cssText = 'position:fixed;inset:0;margin:auto;width:100%;z-index:99;background:#000'; document.body.append(c); await nap(300); await shot('tints'); c.remove();
  $('#grade-reset').click(); await nap(900);
  { // advice from a chat; it stays on for the export
    const now = async () => { for (let i = 0; i < 100; i++) { await nap(200); const [m, s] = $('#total').textContent.split(':'), url = JSON.parse(await webkit.messageHandlers.core.postMessage({ what: 'grab', json: JSON.stringify({ w: 300, step: 1, t: +$('#seek').value * (m * 60 + +s) }) })); if (url) return url; } say('advice: the picture never came'); }; // once it is the one of the moment
    const write = (id, text) => { $(id).value = text; $(id).dispatchEvent(new Event('input')); }, until = async (what, test) => { for (let i = 0; i < 50 && !test(); i++) await nap(200); if (!test()) say(`advice: ${what} NOT done: ${$('#ai-note').textContent}`); }, note = () => $('#ai-note').textContent;
    $('[data-grade=ai]').click(); await nap(200); write('#ai-wish', 'Da tự nhiên, sáng hơn một chút, nền hơi ấm.');
    $('#ai-take').click(); await until('a picture', () => $('#ai-frames img')); await go(9); await nap(600); $('#ai-take').click(); await until('two pictures', () => document.querySelectorAll('#ai-frames img').length === 2); await go(13); await nap(600);
    const before = await now(), img = document.querySelectorAll('#ai-frames img')[1]; say('advice, sent: ' + await cells(img.src)); say('advice, seen: ' + await cells(before)); say(`advice: ${document.querySelectorAll('#ai-frames img').length} pictures of ${img?.naturalWidth}x${img?.naturalHeight}, ${Math.round(img?.src.length * 0.75 / 1024)} KB; ${$('#ai-why').textContent}`);
    $('#ai-save').click(); await until('saving', () => note().startsWith('Đã lưu')); $('#ai-copy').click(); await until('copying pictures', () => note().includes('ảnh. Dán')); $('#ai-prompt').click(); await until('copying words', () => note().startsWith('Đã chép prompt')); await shot('advice');
    { // a picture whose colours are wanted
      const p = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), x = p.getContext('2d'), sky = x.createLinearGradient(0, 0, 0, 300); sky.addColorStop(0, '#275a7f'); sky.addColorStop(0.6, '#d6a46c'); sky.addColorStop(1, '#2a1c14'); x.fillStyle = sky; x.fillRect(0, 0, 400, 300);
      const d = new DataTransfer(); d.items.add(new File([await new Promise(r => p.toBlob(r))], 'mau.png', { type: 'image/png' })); $('#ai-model-file').files = d.files; $('#ai-model-file').dispatchEvent(new Event('change')); await until('the model', () => $('#ai-model img'));
      $('#ai-save').click(); await until('saving the sheet', () => note().startsWith('Đã lưu 1 ảnh')); $('#ai-copy').click(); await until('copying the sheet', () => note().startsWith('Đã chép 1 ảnh')); $('#ai-prompt').click(); await until('copying words', () => note().startsWith('Đã chép prompt')); await shot('model');
    }
    write('#ai-json', '{"pro":{"ev":99}, "mask":{}}'); $('#ai-check').click(); say('advice refused: ' + [...document.querySelectorAll('#ai-out li')].map(l => l.textContent).join(' / '));
    write('#ai-json', '{"schema":"capnhanh-color/1","note":"Sáng và ấm hơn.","pro":{"ev":0.6,"kel":20},"basic":{"contrast":8},"pro_hsl":{"orange":{"sat":20}}}'); $('#ai-check').click(); await shot('advised');
    $('#ai-out .primary').click(); await nap(300); const after = await now(); await shot('applied'); [...document.querySelectorAll('#ai-out button')].at(-1).click(); await nap(300); const undone = await now();
    say(`advice: ${after === before ? 'THE SAME' : 'another picture'}, undone: ${undone === before ? 'as before' : 'NOT as before'}`); $('#redo').click(); await nap(300); say(`advice again: ${await now() === after ? 'the same picture' : 'NOT the same'}`);
    $('#ai-again').click(); await until('the second turn', () => !$('#ai-next').hidden && $('#ai-again').hidden); const seen = document.querySelectorAll('#ai-frames img')[1]; say('advice, second turn sent: ' + await cells(seen.src)); say('advice, second turn seen: ' + await cells(await now()));
    write('#ai-say', 'Da còn hơi đỏ.'); $('#ai-copy').click(); await until('copying the second sheet', () => note().startsWith('Đã chép 1 ảnh')); $('#ai-prompt').click(); await until('the words of the second turn', () => note().startsWith('Đã chép prompt lượt 2')); await shot('turn2');
    $('[data-grade=adjust]').click();
  }
  $('#grade-done').click(); await nap(300);
};
