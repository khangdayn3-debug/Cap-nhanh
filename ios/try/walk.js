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
  const second = sessionStorage.again;
  if (second) {
    const row = await till('the saved project', () => $('#projects .open'));
    say('saved: ' + row.textContent + ' picture ' + !!row.querySelector('img'));
    row.click();
    await till('the project', () => !$('#editor').hidden && document.querySelectorAll('.cue').length); await nap(2500);
    $('[data-tab=cut]').click(); await nap(1500);
    say('opened again: ' + pieces() + ' ' + $('#total').textContent + ' thumbs ' + document.querySelectorAll('.tiles i').length); await shot('again');
    return true;
  }
  say(JSON.stringify({ secure: isSecureContext, page: innerWidth + 'x' + innerHeight, top: getComputedStyle($('#editor')).paddingTop }));
  await nap(800); await shot('home');
  let t0 = performance.now(); $('#pick').click();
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
  t0 = performance.now(); $('#export').click(); const seen = [];
  const said = await till('the export', () => { const s = $('#status-text').textContent; if (s !== seen.at(-1)) seen.push(s); return /^(Xong|Xuất lỗi)/.test(s) && s; }, 150);
  say(said + ' after ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s; ' + seen.slice(0, 3).join(' / ')); await shot('done');
  if (!reload) return true;
  if ($('#other').textContent) { $('#action').click(); await nap(1500); say($('#status-text').textContent); }
  $('#back').click(); await nap(1000); sessionStorage.again = 1; reload();
  return false;
};
