// Put into the page of the build that GitHub tries out.
{
  const ask = (what, about) => webkit.messageHandlers.core.postMessage({ what, json: JSON.stringify(about) }), say = text => ask('note', { text });
  addEventListener('error', e => say(`page error: ${e.message} ${e.filename}:${e.lineno}`));
  addEventListener('unhandledrejection', e => say('rejected: ' + (e.reason?.stack || e.reason)));
  localStorage.engine ??= '"cloud"'; // answered by the try itself; the phone's own hearing is tried at the end
  const hear = async () => { // a voice of the Mac, with a pause of two seconds in the middle
    const wav = await (await fetch('/files/videos/say.wav')).arrayBuffer(), bytes = new Uint8Array(wav), at = bytes.findIndex((_, i) => String.fromCharCode(...bytes.subarray(i, i + 4)) === 'data') + 8, samples = Float32Array.from(new Int16Array(wav.slice(at, at + (wav.byteLength - at & ~1))), v => v / 32768);
    say(`wits ${JSON.stringify(await webkit.messageHandlers.core.postMessage({ what: 'wits', json: '{}' }))}, ${(samples.length / 16000).toFixed(2)} s of speech`);
    let quiet = 0, best = [0, 0]; for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) < 0.005) { if (++quiet > best[1]) best = [i, quiet]; } else quiet = 0;
    say(`silence from ${((best[0] - best[1]) / 16000).toFixed(2)} to ${(best[0] / 16000).toFixed(2)}`);
    const data = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.readAsDataURL(new Blob([samples])); }), t0 = performance.now();
    const { words } = JSON.parse(await webkit.messageHandlers.core.postMessage({ what: 'words', json: JSON.stringify({ data, kind: 'vi' }) }));
    say(`heard in ${((performance.now() - t0) / 1000).toFixed(1)} s: ` + words.map(w => `${w.word.trim()} ${w.start.toFixed(2)}-${w.end.toFixed(2)}`).join(' | '));
  };
  const think = async () => { // the real task for the language model of the phone
    const ask = async (data, text) => JSON.parse(await webkit.messageHandlers.core.postMessage({ what: 'think', json: JSON.stringify({ data, text }) }));
    const t0 = performance.now(), plan = await direct(ask, 'mọi người hay nghĩ là muốn kiếm được nhiều tiền thì phải làm việc thật nhiều nhưng mà sự thật thì không phải vậy người giàu họ không bán thời gian của mình họ xây dựng hệ thống để tiền tự làm ra tiền');
    say(`thought ${((performance.now() - t0) / 1000).toFixed(1)} s: ` + plan.text.replaceAll('\n', ' / '));
    say('sounds: ' + JSON.stringify((await score(ask, plan.text.replace(/[[\]]/g, '').split('\n').map((s, i) => `${i + 1}. ${s}`).join('\n'))).picks));
  };
  addEventListener('load', async () => {
    const shot = async name => { await say('SHOT ' + name); await new Promise(r => setTimeout(r, 5000)); };
    try { if (await walk(say, shot, () => location.reload())) { await hear().catch(e => say('hearing failed: ' + e)); await think().catch(e => say('thinking failed: ' + e)); say('PROBE done'); } } catch (e) { say('PROBE failed: ' + e.message); }
  });
}
