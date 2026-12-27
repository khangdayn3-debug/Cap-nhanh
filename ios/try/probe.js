// Put into the page of the build that GitHub tries out.
{
  const ask = (what, about) => webkit.messageHandlers.core.postMessage({ what, json: JSON.stringify(about) }), say = text => ask('note', { text });
  addEventListener('error', e => say(`page error: ${e.message} ${e.filename}:${e.lineno}`));
  addEventListener('unhandledrejection', e => say('rejected: ' + (e.reason?.stack || e.reason)));
  addEventListener('load', async () => {
    const shot = async name => { await say('SHOT ' + name); await new Promise(r => setTimeout(r, 5000)); };
    try { if (await walk(say, shot, () => location.reload())) say('PROBE done'); } catch (e) { say('PROBE failed: ' + e.message); }
  });
}
