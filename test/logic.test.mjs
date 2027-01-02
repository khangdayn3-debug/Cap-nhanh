import { colour, changes, parseCube, cube, CONTROLS, STRAIGHT, match, skin, placed, inTable, limited, windowAt } from '../color.js';
import * as presets from '../presets.js';
import { likeness } from '../like.js';
import { direct } from '../prompt.js';
import assert from 'node:assert/strict';
import { breakLines, makeCues, place, retime, drawCaption, dragged } from '../captions.js';
import { applyPlan, tidy, planLocally, storyCues, stress } from '../story.js';
import { sync, voiceOf } from '../sync.js';
import { planCamera, zoomAt } from '../camera.js';
import { headBetween } from '../matte.js';
import { splitAudio } from '../transcribe.js';
import worker from '../worker.js';
import { wordsOf } from '../gemini.js';
import * as T from '../timeline.js';
import { fromOld, idOf, titleOf } from '../projects.js';

const w = (text, start, end) => ({ text, start, end });
const words = [w('Xin', 0, .3), w('chào.', .3, .6), w('Hôm', .7, .9), w('nay', .9, 1.1), w('mình', 2.5, 2.8)];
const cues = makeCues(breakLines(words, 4));
assert.deepEqual(cues.map(c => c.words.map(x => x.text).join(' ')), ['Xin chào.', 'Hôm nay', 'mình'], 'splits at sentence end and pause');
assert.ok(cues.every((c, i) => !cues[i + 1] || c.end <= cues[i + 1].start), 'cues never overlap');
for (const max of [1, 3, 4, 8]) for (let n = 1; n < 20; n++) {
  const c = makeCues(breakLines(Array.from({ length: n }, (_, i) => w('w' + i, i * .3, i * .3 + .2)), max));
  assert.ok(c.every(x => x.words.length >= 1 && x.words.length <= max) && c.flatMap(x => x.words).length === n, `even split ${n}/${max}`);
}
const say = text => text.split(' ').map((x, i) => w(x, i * .3, i * .3 + .28));
assert.ok(!makeCues(breakLines(say('đừng cố gắng làm hài lòng tất cả mọi người nhé mình vẫn hạnh phúc'), 4)).some(c => c.words[0].text === 'phúc'), 'compounds stay together');
const talk = say('Đó là đừng lấy đồ thị thành công của người khác đi chậm không phải là đi sai đường');
const flat = list => list.map((x, i) => (x.b ? '|| ' : '') + (x.em ? '*' : '') + x.text).join(' ');
assert.ok(applyPlan(talk, { text: '1. Đó là đừng lấy thành [công] của người khác\n\nĐi chậm\nkhông phải là đi [sai đường.]' }), 'a dropped word does not break the plan');
assert.equal(flat(talk), '|| Đó là đừng lấy đồ thị || *thành *công của người khác || đi chậm không phải là đi *sai *đường', 'compounds are completed, short screens merge');
for (const [text, from, to, want] of [
  ['chỉ là kết quả thôi', 0, 4, 'kết quả'], ['nhẹ nhàng hơn rất là nhiều', 0, 2, 'nhẹ nhàng hơn'], ['vấn đề nhỏ', 1, 2, 'vấn đề nhỏ'], ['bạn có đi', 1, 1, null]
]) {
  const ws = say(text), span = tidy(ws, from, to);
  assert.equal(span && ws.slice(span[0], span[1] + 1).map(x => x.text).join(' '), want);
}
assert.equal(applyPlan(say('một câu hoàn toàn khác'), { text: 'xin chào các bạn' }), false, 'a made-up answer is refused');
const whole = say('Giao thiệp càng nhiều');
applyPlan(whole, { text: '[Giao thiệp càng nhiều]' });
assert.equal(flat(whole), '|| Giao thiệp càng nhiều', 'too much to emphasize: nothing is');
const three = say('đi sai đường');
applyPlan(three, { text: '[đi sai đường]' });
assert.ok(three.some(x => x.em) && three.some(x => !x.em), 'an emphasis never fills its screen');
const many = say('tiền bạc và thời gian của các bạn');
applyPlan(many, { text: '[tiền bạc] và [thời gian] của các bạn' });
assert.ok(!many.some(x => x.em), 'two emphases cancel each other');
for (const [from, pick, want] of [['công ty Lộc Phát tụi em', [2, 3], 'công ty *Lộc *Phát tụi em'], ['công ty *Lộc *Phát tụi em', [2, 3], 'công ty Lộc Phát tụi em'],
  ['công ty *Lộc Phát tụi em', [3], 'công ty *Lộc *Phát tụi em'], ['*công ty Lộc Phát tụi em', [2, 3], 'công ty *Lộc *Phát tụi em'], ['*công *ty *Lộc Phát', [1], '*công ty Lộc Phát']]) {
  const ws = say(from).map(x => ({ ...x, em: x.text[0] === '*', text: x.text.replace('*', '') }));
  stress(ws, new Set(pick.map(i => ws[i])));
  assert.equal(flat(ws), want, 'emphasis by hand from: ' + from);
}
const pace = storyCues(talk);
assert.ok(pace.every(c => Math.abs(c.start - Math.max(0, c.words[0].start - .08)) < 1e-9 && c.words.every((w, i) => c.at[i] <= w.start)), 'screens open with the voice and no word comes late');
assert.ok(pace.every((c, i) => c.end > c.start && (!i || c.start >= pace[i - 1].end) && c.at.every(a => a >= c.start && a < c.end)), 'screens never overlap');
const moves = pace.map(c => c.move).filter(m => m !== undefined);
assert.ok(moves.length > 1 && moves.every((m, i) => !i || m !== moves[i - 1]) && pace.every(c => (c.move !== undefined) === c.words.some(w => w.em)), 'emphasis comes in another way each time');
const kept = retime(pace[2].words, 'đi *chậm* không phải là *đi lạc*', true);
assert.deepEqual([kept[0].b, kept.map(x => x.em)], [true, [false, true, false, false, false, true, true]], 'asterisks set the emphasis');
const solo = say('hôm nay mình nói về thành công trong cuộc sống của các bạn trẻ bây giờ');
planLocally(solo);
assert.ok(solo[0].b && solo.some(x => x.em) && storyCues(solo).flatMap(c => c.parts.flat()).length === solo.length, 'the offline plan keeps every word');
assert.equal(retime(words.slice(0, 2), 'Xin chao')[1].start, .3, 'same count keeps times');
assert.equal(retime([{ ...words[0], color: '#f00' }, words[1]], 'Xin một chào')[0].color, '#f00', 'a colored word keeps its color');
const re = retime(words.slice(0, 2), 'a b c');
assert.ok(re.length === 3 && re[0].start === 0 && Math.abs(re[2].end - .6) < 1e-9, 'new count fills the same span');
assert.equal(retime([{ ...words[0], font: 'script' }, words[1]], 'Xin một chào')[0].font, 'script', 'a word keeps its own font');
assert.deepEqual(retime(words.slice(0, 2), ' '), [], 'empty text deletes');
assert.deepEqual(makeCues([...re, ...words.slice(2)]).map(c => c.words.length), [3, 2, 1], 'an edit leaves the other lines alone');

const shot = (start, end, em) => ({ start, end, words: [{ ...w('nói', start, end), em }] });
const shots = planCamera([shot(0, 2), shot(2, 4, true), shot(4, 6), shot(6, 8, true), shot(8.2, 10, true), shot(10, 12)]);
const sizes = Array.from({ length: 12 * 60 }, (_, i) => zoomAt(shots, i / 60)), settled = t => +zoomAt(shots, t).toFixed(3);
assert.deepEqual([0, 1.5, 3.5, 5.5, 7.5, 8.1, 9.5, 11.5].map(settled), [1.39, 1, 1.25, 1, 1.25, 1.25, 1.25, 1], 'an opening move, then close only while an important caption shows');
assert.deepEqual([0, 1.5, 3.5].map(t => +zoomAt(planCamera([shot(0.2, 2, true), shot(2, 4)]), t).toFixed(3)), [1, 1.39, 1], 'important first words: the opening closes in');
assert.ok(sizes.every((z, i) => z >= 1 && z <= 1.39 && (!i || Math.abs(z - sizes[i - 1]) < 0.04)), 'the picture always fills the frame and never jumps');
assert.equal(zoomAt([], 5), 1, 'off means still');

const seat = (head, deep = 40) => place(1920, { y: 70, deep }, { head }, 300, 170);
assert.deepEqual([seat(undefined).behind, seat(1).behind, seat(0.1).behind, seat(0.5).behind], [false, false, false, true], 'behind the head only when there is one and room above it');
assert.ok(seat(0.5).top + 300 > 960 && seat(0.5, 100).top > seat(0.5).top && seat(0.1).top === seat(undefined).top, 'the last line dips behind the head');
assert.deepEqual([headBetween([.4, .3, 1, .5], 0, .6, () => 1), headBetween([1, 1], 0, 1, () => 1), headBetween([.3], 0, .2, () => 1.25)], [.3, 1, .25], 'the highest point counts, zoom included');

const old = fromOld('words:a:b.mov:123', words);
assert.deepEqual([old.id, old.name, old.size, old.duration], [idOf({ name: 'a:b.mov', size: 123 }), 'a:b.mov', 123, 2.8], 'work from before projects existed is found by the same video');
assert.deepEqual([titleOf(old), titleOf({ words: [], name: 'x' })], ['Xin chào. Hôm nay mình', 'x']);

const rate = 100, loud = new Float32Array(70 * rate).fill(.5);
loud.fill(0, 27 * rate, 28 * rate); // the pause where the first cut belongs
const parts = splitAudio(loud, rate);
assert.ok(parts[0][1] >= 27 * rate && parts[0][1] <= 28 * rate, 'cuts in the pause');
assert.ok(parts.every(([a, b], i) => b - a <= 30 * rate && a === (parts[i - 1]?.[1] ?? 0)) && parts.at(-1)[1] === loud.length, 'covers everything');

const call = (init, run) => worker.fetch(new Request('https://a.dev/api/transcribe?lang=vi', { method: 'POST', body: 'AAAA', ...init }), { AI: { run } });
const headers = { origin: 'https://a.dev' }, word = { word: ' Xin', start: 0, end: 1 };
let sent;
const ok = await call({ headers }, async (model, input) => { sent = input; return { segments: [{ words: [word] }, {}] }; });
assert.deepEqual(await ok.json(), { words: [word] });
assert.equal(sent.language, 'vi');
assert.equal((await call({ headers: { origin: 'https://evil.dev' } })).status, 403, 'other sites refused');
assert.equal((await call({ headers, body: 'A'.repeat(3_000_001) })).status, 400, 'oversized refused');
assert.equal((await call({ headers }, async () => { throw new Error('4006: daily free allocation of 10,000 neurons used'); })).status, 429);
const answers = ['Đi chậm nhé\nkhông phải là đi sai đường\nvậy thôi', '1 | đi chậm\n2 | đi sai đường\n3 | -\n9 | lạc'];
const plan = await worker.fetch(new Request('https://a.dev/api/direct', { method: 'POST', body: 'xin chào', headers }), { AI: { run: async () => ({ choices: [{ message: { content: answers.shift() } }] }) } });
assert.deepEqual(await plan.json(), { text: '[Đi chậm] nhé\nkhông phải là [đi sai đường]\nvậy thôi' });
const mutedOne = say('xin chào các bạn').map(w => ({ ...w, off: true }));
assert.deepEqual(drawCaption(null, 1080, 1920, .1, storyCues(mutedOne), { style: 'story' }), [], 'a caption turned off is never drawn');
assert.ok(retime(mutedOne, 'xin chào', true).every(w => w.off), 'and stays off when its text is edited');
// The voice says six words, half a second each, with a pause from 1.5 to 3 s.
const heard = 'công trình đợt này là hai'.split(' ').map((text, i) => ({ text, start: i * .5 + (i > 2) * 1.5, end: i * .5 + .5 + (i > 2) * 1.5 }));
const at = (text, H = heard, voice) => { const ws = text.split(' ').map(text => ({ text })); sync(ws, H, voice, 0, 5); return ws.map(w => +w.start.toFixed(2)); };
assert.deepEqual(at('công trình này là 2'), [0, .5, 3, 3.5, 4], 'a deleted word leaves the others on the voice, a corrected one keeps its time');
assert.deepEqual(at('trình đợt này là hai'), [.5, 1, 3, 3.5, 4], 'also when it was the first');
assert.deepEqual(at('công trình đợt này là hai', heard.filter(h => h.text !== 'đợt')).filter((_, i) => i !== 2), [0, .5, 3, 3.5, 4], 'an added word moves none of the others');
const tone = Float32Array.from({ length: 5000 }, (_, i) => i < 1500 || i >= 3000 && i < 4500 ? Math.sin(i) : 0), gap = heard.filter((_, i) => i < 3 || i > 4);
assert.ok(at('công trình đợt này là hai', gap, voiceOf(tone, 1000)).every((t, i) => Math.abs(t - heard[i].start) < .06), 'words that were not heard start after the pause');
assert.ok(at('một hai ba bốn năm sáu bảy tám', []).every((t, i, l) => !i || t > l[i - 1]), 'nothing heard: still in order');
const info = (text, a, b) => ({ type: 'word_info', text, start_offset: a, end_offset: b });
assert.deepEqual(wordsOf({ text: 'Xin chào, mình là Lộc.', annotations: [info('Xin', undefined, '0.300s'), info('chào', '0.300s', '0.600s'), { type: 'other' }, info('mình là', '1s', '1.600s'), info('Lộc', '2s', '2.500s')] })
  .map(w => [w.text, ...w.timestamp.map(t => +t.toFixed(2))]), [['Xin', 0, .3], ['chào,', .3, .6], ['mình', 1, 1.4], ['là', 1.4, 1.6], ['Lộc.', 2, 2.5]], 'Gemini words keep their time and punctuation');

/* the timeline: a video of 10 s, one word per second */
const spoken = 'không một hai ba bốn năm sáu bảy tám chín'.split(' ').map((text, i) => ({ text, start: i + .1, end: i + .9, b: i % 3 === 0, br: i % 3 === 0 }));
const said = (e, ws = spoken) => T.onTimeline(ws, e).map(w => `${w.text}@${w.start.toFixed(1)}`).join(' ');
const view = e => T.shots(e).map(s => `${s.gap ? 'black' : s.media || 'own'}:${s.start.toFixed(1)}-${s.end.toFixed(1)}/${s.from.toFixed(1)}`).join(' ');
const pic = (d = 2) => ({ media: 'p', still: true, from: 0, to: d, vol: 0 });
let e = T.fresh(10);
assert.ok(T.untouched(e, 10));
T.cut(e, 3); T.cut(e, 5);
assert.equal(view(e), 'own:0.0-10.0/0.0', 'cuts alone do not show');
assert.equal(T.cut(e, 5.1), null, 'too close to a cut');
T.lay(e, 'over', 6, pic());
assert.ok(T.remove(e, { lane: 'main', i: 1 }));
assert.equal(view(e), 'own:0.0-3.0/0.0 own:3.0-4.0/5.0 p:4.0-6.0/0.0 own:6.0-8.0/8.0', 'the rest closes up and the picture stays on its words');
assert.equal(said(e), 'không@0.1 một@1.1 hai@2.1 năm@3.1 sáu@4.1 bảy@5.1 tám@6.1 chín@7.1');
const onCut = T.cuesOn(spoken, e, makeCues);
assert.deepEqual(onCut.map(c => c.words.map(w => w.text).join(' ')), ['không một hai', 'năm', 'sáu bảy tám', 'chín'], 'a caption that lost its first word still starts anew');
assert.ok(onCut.every(c => c.words.every(w => spoken.includes(w))) && T.cuesOn(spoken, e, storyCues).every(c => c.parts.flat().every(w => spoken.includes(w))), 'captions hold the words themselves');
assert.deepEqual(T.reach(e, { lane: 'main', i: 0 }, 'right', 10).map(x => +x.toFixed(2)), [-2.8, 2], 'pulled open as far as the next piece');
T.trim(e, { lane: 'main', i: 0 }, 'right', 1);
assert.equal(said(e).split(' ').slice(3, 5).join(' '), 'ba@3.1 năm@4.1', 'a cut can be pulled open again');
assert.equal(e.over[0].at, 5);
T.trim(e, { lane: 'main', i: 1 }, 'left', 1);
assert.equal(said(e).split(' ').slice(3, 5).join(' '), 'ba@3.1 sáu@4.1');
assert.equal(e.over[0].at, 4);
e = T.fresh(10);
T.insert(e, 4, pic());
assert.equal(view(e), 'own:0.0-4.0/0.0 p:4.0-6.0/0.0 own:6.0-10.0/4.0'.replace('10.0/4.0', '12.0/4.0'));
assert.ok(said(e).includes('ba@3.1 bốn@6.1'), 'captions wait for the inserted picture');
assert.deepEqual(T.cuesOn(spoken, e, makeCues).slice(1, 3).map(c => c.words[0].text), ['ba', 'bốn'], 'and do not hang over it');
T.detach(e);
T.remove(e, { lane: 'main', i: 2 });
assert.equal(view(e), 'own:0.0-4.0/0.0 p:4.0-6.0/0.0 black:6.0-12.0/0.0', 'the voice goes on alone');
assert.ok(said(e).endsWith('chín@11.1'));
T.insert(e, 2, pic(1));
assert.ok(said(e).includes('một@1.1 hai@3.1') && T.lanes(e).length === 13, 'an insert moves a voice of its own too');
assert.deepEqual(T.sounds(e).map(s => [s.start, s.end, s.from, s.loud]), [[0, 2, 0, 1], [3, 5, 2, 1], [7, 13, 4, 1]]);
e = T.fresh(10);
T.lay(e, 'music', 0, { media: 'm', from: 0, to: 4, vol: .3 });
assert.deepEqual(T.lay(e, 'music', 1, { media: 'm', from: 0, to: 30, vol: .3 }), { lane: 'music', i: 1 });
assert.deepEqual([e.music[1].at, T.sounds(e).at(-1).end, T.lanes(e).length], [4, 10, 10], 'music takes the next free place and ends with the video');
assert.deepEqual(T.space(e, [{ lane: 'music', i: 0 }]), [0, 0]);
assert.equal(T.remove(e, { lane: 'main', i: 0 }), false, 'the last piece stays');
e = T.fresh(10); T.cut(e, 4); T.remove(e, { lane: 'main', i: 0 });
const lostWord = { start: 1, end: 1.5 }; T.hearable(lostWord, e);
assert.equal(lostWord.start, 4, 'a word typed into a cut is heard next to it');
assert.deepEqual(T.headsOn([.1, .2, .3, .4, .5, .6, .7, .8, .9, .9], e, 1), [.5, .6, .7, .8, .9, .9, 1]);
const clip = (d, media = 'v') => ({ media, from: 0, to: d });
e = T.fresh(10); T.cut(e, 4); T.cut(e, 7);
T.swap(e, { lane: 'main', i: 1 }, clip(9), true);
assert.equal(view(e), 'own:0.0-4.0/0.0 v:4.0-7.0/0.0 own:7.0-10.0/7.0', 'another picture for as long as the old one');
assert.ok(said(e).includes('bốn@4.1') && T.sounds(e).length === 1, 'the voice goes on over it, the new clip is silent');
T.swap(e, { lane: 'main', i: 0 }, clip(1, 'w'), true);
assert.equal(view(e), 'w:0.0-1.0/0.0 own:1.0-4.0/1.0 v:4.0-7.0/0.0 own:7.0-10.0/7.0', 'a short one does not move the rest off the voice');
e = T.fresh(10); T.cut(e, 4); T.cut(e, 7); T.lay(e, 'over', 8, pic(1));
T.swap(e, { lane: 'main', i: 1 }, clip(2), false);
assert.equal(view(e), 'own:0.0-4.0/0.0 v:4.0-6.0/0.0 own:6.0-7.0/7.0 p:7.0-8.0/0.0 own:8.0-9.0/9.0', 'without the voice the rest closes up');
assert.ok(!said(e).includes('bốn') && T.sounds(e).some(s => s.media === 'v' && s.loud === 1));
T.swap(e, { lane: 'over', i: 0 }, { ...pic(Infinity), media: 'q' });
assert.deepEqual([e.over[0].at, e.over[0].to, e.over[0].media], [7, 1, 'q']);
T.lay(e, 'music', 0, { media: 'm', from: 0, to: 4, vol: .3 });
e.mute = true;
assert.deepEqual(T.sounds(e).map(s => s.media), ['m'], 'muted clips leave the music');
assert.ok(said(e).startsWith('không@0.1'), 'and the captions');
T.detach(e);
assert.deepEqual(T.sounds(e).map(s => s.media), [undefined, undefined, 'm'], 'and a voice of its own');
assert.ok(!T.untouched({ ...T.fresh(10), mute: true }, 10));
e = T.fresh(20); for (const at of [2, 5, 9]) T.lay(e, 'over', at, pic(1)); T.lay(e, 'music', 4, { media: 'm', from: 0, to: 2, vol: .3 });
const pair = [{ lane: 'over', i: 0 }, { lane: 'over', i: 1 }];
assert.deepEqual(T.space(e, pair), [-2, 3], 'neighbours that move along are no obstacle');
assert.deepEqual(T.space(e, [...pair, { lane: 'music', i: 0 }]), [-2, 3]);
T.move(e, pair, 3);
assert.deepEqual(e.over.map(o => o.at), [5, 8, 9]);
e = T.fresh(10); T.cut(e, 4); T.cut(e, 7); T.lay(e, 'over', 1, pic(1)); T.lay(e, 'over', 8, pic(1));
assert.ok(T.clear(e, [{ lane: 'main', i: 0 }, { lane: 'over', i: 0 }, { lane: 'main', i: 1 }]));
assert.equal(view(e), 'own:0.0-1.0/7.0 p:1.0-2.0/0.0 own:2.0-3.0/9.0', 'several at once');
assert.equal(T.clear(e, [{ lane: 'main', i: 0 }]), false);
const far = retime([{ text: 'xin', start: 0, end: 1, dx: .1, dy: -.2 }, { text: 'chào', start: 1, end: 2, dx: .1, dy: -.2 }], 'xin chào bạn');
assert.ok(far.length === 3 && far.every(w => w.dx === .1 && w.dy === -.2), 'an edited caption stays where it was dragged');
const by = (dx, dy) => dragged(100, 200, { words: [{ dx, dy }] }, 30, 70, 120, 140);
assert.deepEqual([by(.1, -.1), by(9, 9), by(), by(-9, -9)], [{ x: 10, y: -20 }, { x: 30, y: 60 }, { x: 0, y: 0 }, { x: -30, y: -120 }], 'and inside the frame');
e = T.fresh(10); T.lay(e, 'fx', 2, { media: 's', from: 0, to: .5, vol: 1 }); T.lay(e, 'fx', 6, { media: 's', from: 0, to: 1, vol: 1 });
assert.ok(!T.untouched(e, 10) && T.sounds(e).filter(s => s.media === 's').length === 2);
T.insert(e, 4, pic(3));
assert.deepEqual(e.fx.map(p => p.at), [2, 9], 'an effect stays with its moment');
T.remove(e, { lane: 'main', i: 1 });
assert.deepEqual(e.fx.map(p => p.at), [2, 6]);
e.mute = true; assert.ok(T.sounds(e).length === 2, 'muting the clips leaves the effects');
// the magnet and moving the video itself
const spots = e => T.lanes(e).main.filter(p => !p.gap).map(p => `${p.media || p.from}@${+p.at.toFixed(2)}`).join(' ');
e = T.fresh(10); T.cut(e, 4); T.cut(e, 7); T.lay(e, 'over', 5, pic(1)); T.lay(e, 'fx', 8, { media: 's', from: 0, to: .5, vol: 1 });
assert.deepEqual([T.slot(e, 0, 3, .5), T.slot(e, 0, 4.4, .5), T.slot(e, 0, 4.6, .5), T.slot(e, 0, 9, .5), T.slot(e, 2, 6.4, .5), T.slot(e, 2, 1, .5)], [0, 0, 1, 2, 1, 0]);
assert.deepEqual(T.reorder(e, 1, 0), { lane: 'main', i: 0 });
assert.equal(spots(e), '4@0 0@3 7@7');
assert.deepEqual([e.over[0].at, e.fx[0].at], [1, 8], 'what lies over a piece goes along');
const heardNow = T.onTimeline(words, e);
assert.ok(heardNow.every((w, i) => !i || w.start >= heardNow[i - 1].start) && heardNow.length === words.length, 'words follow the new order');
assert.ok(T.cuesOn(words, e, makeCues).every(c => c.words.every((w, i) => !i || words.indexOf(w) > words.indexOf(c.words[i - 1]))), 'and no caption joins two places');
assert.deepEqual(T.reach(e, { lane: 'main', i: 0 }, 'right', 10), [-2.8, 0], 'the voice is not heard twice after moving');
e = T.fresh(10); T.cut(e, 4); T.cut(e, 7); T.magnet(e, false); T.lay(e, 'fx', 8, { media: 's', from: 0, to: .5, vol: 1 });
T.remove(e, { lane: 'main', i: 1 });
assert.equal(spots(e), '0@0 7@7', 'without the magnet a gap stays');
assert.ok(T.shots(e).some(s => s.gap && s.start === 4 && s.end === 7) && e.fx[0].at === 8);
assert.deepEqual(T.space(e, [{ lane: 'main', i: 2 }]), [-3, 60]);
assert.deepEqual(T.move(e, [{ lane: 'main', i: 2 }], -3), [{ lane: 'main', i: 1 }]);
assert.ok(spots(e) === '0@0 7@4' && e.fx[0].at === 5 && e.main.length === 2);
assert.deepEqual(T.move(e, [{ lane: 'main', i: 0 }], 0), [{ lane: 'main', i: 0 }]);
assert.deepEqual(T.trim(e, { lane: 'main', i: 1 }, 'left', 1), { lane: 'main', i: 2 });
assert.equal(spots(e), '0@0 8@5');
assert.deepEqual(T.reach(e, { lane: 'main', i: 2 }, 'left', 10), [-1, 1.8]);
T.insert(e, 4, pic(3));
assert.equal(spots(e), '0@0 p@4 8@7', 'an empty stretch is filled before anything moves');
T.move(e, [{ lane: 'main', i: 2 }], 2);
T.magnet(e, true);
assert.ok(spots(e) === '0@0 p@4 8@7' && !e.free && e.main.length === 3, 'the magnet closes the gaps');
// a full track: new music takes over at the playhead instead of landing after the video
{
  const e = T.fresh(10), song = to => ({ media: 'm', from: 0, to, vol: .3 }), read = () => e.music.map(p => [p.at, p.to - p.from]);
  T.lay(e, 'music', 0, song(10), 10); T.lay(e, 'music', 4, song(6), 10);
  assert.deepEqual(read(), [[0, 4], [4, 6]]);
  T.lay(e, 'music', 0, song(10), 10);
  assert.deepEqual(read(), [[0, 4], [4, 6]].map(([at, n]) => [at, n]));
  T.lay(e, 'music', 4, song(6), 10);
  assert.deepEqual(read(), [[0, 4], [4, 6]]);
}
// pictures between the two rows
{
  const clip = (to, more) => ({ media: 'm1', from: 0, to, vol: 0, ...more }), read = e => [e.main.map(p => [p.gap ? 'gap' : p.media || 'own', p.from, p.to]), e.over.map(p => [p.at, p.media || 'own', p.to - p.from])];
  let e = T.fresh(10); T.detach(e); e.main[0].to = 9; e.over = [clip(7, { at: 9.2 })]; // dropped behind the last picture: the voice above it is left whole
  assert.deepEqual(T.climb(e, { lane: 'over', i: 0 }, 9.3), { lane: 'main', i: 1 });
  assert.deepEqual(read(e), [[['own', 0, 9], ['m1', 0, 7]], []]); assert.deepEqual(e.voice, [{ at: 0, from: 0, to: 10 }]); assert.equal(e.main[1].at, undefined);
  assert.deepEqual(T.climb(e, { lane: 'main', i: 1 }, 5), { lane: 'over', i: 0 }); // and up again
  assert.deepEqual(read(e), [[['own', 0, 9]], [[5, 'm1', 7]]]);
  const was = structuredClone(e); assert.equal(T.climb(e, { lane: 'main', i: 0 }, 0), null); assert.deepEqual(e, was); // the last piece stays
  e = T.fresh(10); T.cut(e, 4); e.over = [clip(2, { at: 3 })]; T.climb(e, { lane: 'over', i: 0 }, 3.4); // at the nearest cut
  assert.deepEqual(read(e)[0], [['own', 0, 4], ['m1', 0, 2], ['own', 4, 10]]);
  e = T.fresh(10); T.cut(e, 4); T.cut(e, 6); T.climb(e, { lane: 'main', i: 1 }, 4); // the project's own video: nothing else moves, the voice goes on
  assert.deepEqual(read(e), [[['own', 0, 4], ['gap', 0, 2], ['own', 6, 10]], [[4, 'own', 2]]]);
  assert.deepEqual(T.shots(e).map(s => [s.start, s.end, s.from]), [[0, 10, 0]]); assert.equal(T.sounds(e).length, 1);
  T.climb(e, { lane: 'over', i: 0 }, 4.1); assert.deepEqual(read(e), [[['own', 0, 4], ['own', 4, 6], ['own', 6, 10]], []]); // back into the hole
  e = T.fresh(10); T.magnet(e, false); e.over = [clip(2, { at: 3 })]; T.climb(e, { lane: 'over', i: 0 }, 12); assert.deepEqual(read(e)[0], [['own', 0, 10], ['gap', 0, 2], ['m1', 0, 2]]); // magnet off: right there
}
// music that swells, dies away and blends
{
  const song = (at, from, to, more) => ({ at, from, to, media: 'a', vol: 1, ...more }), heard = e => T.sounds(e).filter(s => s.media).map(s => [s.media, s.start, s.end, s.from, s.rise || 0, s.fall || 0]);
  let e = T.fresh(20); e.music = [song(0, 0, 30, { rise: 2, fall: 3 })];
  assert.deepEqual(heard(e), [['a', 0, 20, 0, 2, 3]]); // it dies away at the end of the video, not of the song
  T.cut(e, 8, { lane: 'music', i: 0 }); assert.deepEqual(heard(e), [['a', 0, 20, 0, 2, 3]]); assert.deepEqual(T.joints(e), [1]); assert.ok(T.seam(e, 1)); // a cut alone is not heard
  T.blend(e, 1, 4, () => 100); e.music[1].rise = 3; assert.deepEqual(e.music.map(p => p.at), [0, 8]); assert.deepEqual(heard(e), [['a', 0, 20, 0, 2, 3]]); delete e.music[1].rise; delete e.music[1].blend; // nor is blending there
  assert.equal(e.music[0].fall, undefined); assert.equal(e.music[1].rise, undefined);
  e.music[1] = song(8, 0, 12, { media: 'b' }); assert.ok(!T.seam(e, 1)); assert.deepEqual(T.joints(e), [1]);
  T.blend(e, 1, 4, () => 100); assert.deepEqual(heard(e), [['a', 0, 12, 0, 2, 4], ['b', 8, 20, 0, 4, 0]]); // the first has more to give
  T.blend(e, 1, 0, () => 100); assert.deepEqual(heard(e), [['a', 0, 8, 0, 2, 0], ['b', 8, 20, 0, 0, 0]]);
  T.blend(e, 1, 3, () => 8); assert.deepEqual(e.music.map(p => [p.at, p.to]), [[0, 5], [5, 12]]); assert.deepEqual(heard(e)[0], ['a', 0, 8, 0, 2, 3]); // it has not: the next comes earlier
  e.music[1].at = 9; assert.deepEqual(heard(e), [['a', 0, 5, 0, 2, 0], ['b', 9, 20, 0, 0, 0]]); // apart, nothing blends
}
// stacked captions
{
  const { pile } = await import('../story.js'), { marksOf } = await import('../captions.js'), said = 'một cái tip mà có thể khiến cuộc sống'.split(' ').map((text, i) => ({ text, start: i, end: i + 1 }));
  const rows = pile(said, 5).map(r => r.map(w => w.text).join(' '));
  assert.equal(rows.join(' '), said.map(w => w.text).join(' '));
  assert.ok(rows.length >= 3 && rows.length <= 5 && rows.at(-1) === 'cuộc sống', rows.join(' / '));
  assert.deepEqual([pile([], 2), pile(said.slice(0, 1), 1).length], [[], 1]);
  const { byHand } = await import('../story.js'), need = 'nhu cầu xây dựng sửa chữa'.split(' ').map((text, i) => ({ text, em: i > 3 })), read = () => byHand(need)?.map(r => r.map(p => p.map(w => w.text).join(' ')).join('|')).join(' / ');
  assert.equal(read(), undefined);
  need[2].nl = true;
  assert.equal(read(), 'nhu cầu / xây dựng|sửa chữa');
  need.forEach(w => { w.single = true; });
  assert.equal(read(), 'nhu cầu xây dựng|sửa chữa');
  assert.deepEqual([marksOf({ upright: true }).upright, marksOf({ single: true }).single], [true, true]);
}
// sounds of the captions
{
  const { ring, bellOf, aboutBell, hitOf, BELLS } = await import('../bells.js'), cue = (t, text, em) => { const words = text.split(' ').map((x, i) => ({ text: x, start: t + i * .3, end: t + i * .3 + .28, em: em.split(' ').includes(x) })); return { words, parts: [], at: words.map(w => w.start - .08), start: t, end: t + 2 }; };
  const make = () => [cue(1, 'nhà này đẹp lắm', 'đẹp'), cue(3, 'giá chỉ 5 tỷ', '5 tỷ'), cue(5, 'không có gì', ''), cue(8, 'nhà của bạn', 'bạn'), cue(9.5, 'gọi ngay nhé', 'ngay')], on = { sfx: true }, any = id => aboutBell(id) || { media: id, hit: .3, long: 1, vol: .5 }, go = (cues, look = on) => ring(cues, look, any);
  const turns = { sfx: true, sfxKey: 'turns' }, cues = make(), plan = go(cues, turns), kind = p => BELLS[p.media].for || p.media, on_ = p => p.at + BELLS[p.media].hit - p.from;
  assert.deepEqual(plan.map(kind), ['lead', 'key', 'lead', 'count', 'lead', 'key', 'lead']); // too close to another: 'nhà' before 'bạn', and 'ngay' after it
  for (const p of plan) assert.ok(Math.abs(on_(p) - Math.max(0, p.auto - .08)) < 1e-6, p.media); // every sound falls on its word, also when shortened
  assert.ok(plan.every((p, i) => !i || p.at >= plan[i - 1].at + plan[i - 1].to - plan[i - 1].from - 1e-6)); // and they stand one after the other
  { // sounds that fit what is said: by single words, or as an AI chose
    const { settle, guess } = await import('../bells.js'), { score, SOUNDS } = await import('../prompt.js'), { KIT } = await import('../kit.js'), has = new Set(Object.values(KIT).flat().map(k => k[0]));
    const alone = { sfx: true, sfxLead: 'none' }, heard = cues => go(cues, alone).map(p => [p.auto, p.media]);
    assert.deepEqual(heard(make()), [[1.6, 'kit:shimmer-medium-sparkle'], [3.6, 'kit:money-register'], [9.5, 'kit:phone-vibrate-table']]);
    const g = text => guess(text.split(' ').map(text => ({ text })))?.id;
    assert.deepEqual([g('Đó là một sai lầm!'), g('mình không sai đâu'), g('đánh giá của khách'), g('kiếm tiền mỗi ngày')], ['notification-error-clear', undefined, undefined, 'money-register']);
    const { picks } = await score(async () => '1 | đẹp lắm | shimmer-short-soft\n3 | gì | `whoosh-fast-soft`\n4 | lạc | no-such\n5 | không có chữ này | tone-ding-high\nxong', ''), read = make();
    settle(read, picks); read.forEach(c => c.words.forEach(w => { w.read = true; }));
    assert.deepEqual(read.map(c => c.words.findIndex(w => w.fit)), [2, -1, 2, -1, 1]); assert.deepEqual(heard(read).map(h => h[1]), ['kit:shimmer-short-soft', 'kit:whoosh-fast-soft', 'kit:tone-ding-high']);
    const named = SOUNDS.split('THE SOUNDS')[1].split('ANSWER')[0].match(/[a-z0-9]+(-[a-z0-9]+)+/g); assert.ok(named.length > 80); for (const id of [...named, ...SOUNDS.split('EXAMPLE')[1].match(/[a-z0-9]+(-[a-z0-9]+)+/g)]) assert.ok(has.has(id), id);
    for (const id of (await import('../bells.js')).TOPICS.map(t => t[0])) assert.ok(has.has(id), id);
    const ai = await worker.fetch(new Request('https://a.dev/api/sound', { method: 'POST', body: '1. nhà đẹp', headers }), { AI: { run: async () => ({ response: '1 | đẹp | shimmer-short-soft' }) } }); assert.deepEqual(await ai.json(), { picks: [[1, 'đẹp', 'shimmer-short-soft']] });
  }
  assert.deepEqual(go(cues, { sfx: true, sfxLead: 'none', sfxKey: 'chime' }).map(p => p.media), ['chime', 'chime', 'chime']);
  assert.deepEqual(go(cues, { sfx: false }), []);
  const own = make(); own[2].words[1].sfx = own[2].words[2].sfx = 'pop'; own[0].words[2].sfx = 'none';
  assert.deepEqual(go(own, { sfx: false }).map(p => [p.media, p.auto]), [['pop', own[2].words[1].start]]); // chosen by hand it sounds without the switch, once for words side by side
  assert.ok(!go(own).some(p => p.auto === own[0].words[2].start));
  assert.deepEqual(ring(own, { sfx: false }, () => null), []);
  own[2].words[0].off = true; assert.deepEqual(go(own, { sfx: false }), []);
  assert.ok(Math.abs(hitOf([0, 10, 60, 255, 200, 30], 20) - .175) < 1e-9 && hitOf([255, 30], 20) === 0);
  const e = T.fresh(20), n = plan.length; assert.ok(T.chime(e, plan)); assert.ok(!T.chime(e, plan)); assert.equal(e.fx.length, n);
  const gone = e.fx.shift().auto; assert.ok(!T.chime(e, plan) && e.fx.length === n - 1); // deleted by hand: stays away
  e.fx.at(-1).at += 1; T.chime(e, plan); assert.ok(e.fx.at(-1).own && e.fx.at(-1).at === plan.at(-1).at + 1); // moved by hand: stays there
  T.chime(e, plan.map(p => p.auto === gone ? { ...p, by: 'chime', media: 'chime' } : p)); assert.equal(e.fx.length, n); // another sound asked for there: comes
  const other = T.fresh(20); T.chime(other, plan); T.chime(other, plan.map(p => ({ ...p, at: p.at + 2 }))); assert.deepEqual(other.fx.map(p => p.at), plan.map(p => p.at + 2)); // else it follows its word
  T.lay(other, 'fx', 15, { media: 'm1', from: 0, to: 1, vol: 1 }); T.chime(other, []); assert.deepEqual(other.fx.map(p => p.media), ['m1']);
  for (const id of Object.keys(BELLS)) { const { file, duration } = bellOf(id); assert.equal(file.size, 44 + Math.round(duration * 96000)); }
  assert.equal(bellOf('m1'), undefined);
  const { KIT } = await import('../kit.js'), { readFileSync } = await import('node:fs'), all = Object.values(KIT).flat(); assert.equal(new Set(all.map(k => k[0])).size, all.length);
  for (const [id, , long, hit, vol] of all) { const f = readFileSync(new URL(`../public/sfx/${id}.wav`, import.meta.url)); assert.ok(f.toString('latin1', 36, 40) === 'data' && f.readUInt32LE(24) === 48000 && f.readUInt16LE(22) === 1 && Math.abs((f.length - 44) / 96000 - long) < .002 && hit < long + .2 && vol > 0 && vol <= 1, id); }
}
// transitions
{
  const { KINDS, crossing, at, brush } = await import('../transitions.js'), e = T.fresh(10); T.cut(e, 4); T.cut(e, 4.4); // own video at 0-4, 4-4.4, 4.4-10
  assert.equal(T.shots(e).length, 1); assert.deepEqual(T.cuts(e), [1, 2]);
  T.cross(e, [1, 2], 'slide', 1); const s = T.shots(e);
  assert.equal(T.untouched(e, 10), false); assert.deepEqual(s.map(s => [s.start, s.end, s.enter?.half.toFixed(2)]), [[0, 4, undefined], [4, 4.4, '0.20'], [4.4, 10, '0.20']]); // never longer than the piece in between
  assert.equal(T.lanes(e).length, 10); assert.equal(T.sounds(e).filter(s => !s.media).length, 1); // the voice does not notice
  assert.equal(crossing(s, 0, 3.7), null); const c = crossing(s, 0, 3.9), d = crossing(s, 1, 4.1); assert.ok(Math.abs(c.x - .25) < 1e-6 && Math.abs(c.secs - .4) < 1e-6 && Math.abs(d.x - .75) < 1e-6 && crossing(s, 1, 4.3).x < .5 && crossing(s, 2, 9) === null);
  T.cut(e, 7); assert.ok(!e.main[3].enter && e.main[2].enter); T.cut(e, 2); assert.deepEqual(e.main.map(p => !!p.enter), [false, false, true, true, false]); // the first half keeps it
  T.swap(e, { lane: 'main', i: 2 }, { media: 'm1', still: true, from: 0, to: Infinity }, true); assert.ok(e.main[2].enter);
  T.lay(e, 'over', 3, { media: 'm2', from: 0, to: 1.2, vol: 0 }); assert.ok(!T.shots(e).some(s => s.start === 4 && s.enter)); // covered by a picture: nothing to see
  T.cross(e, T.cuts(e), '', 1); assert.ok(!e.main.some(p => p.enter));
  const f = T.fresh(10); T.cut(f, 5); T.cross(f, [1], 'click', 1); f.free = true; T.move(f, [{ lane: 'main', i: 1 }], 1); assert.ok(!T.cuts(f).length && !T.shots(f).some(s => s.enter)); // nothing before it
  for (const kind of Object.keys(KINDS)) for (const x of [0, 1]) { const { dx, s, r, split, gain } = at(kind, x); assert.deepEqual([dx, s, r, split, gain].map(v => v + 0), [0, 1, 0, 0, 1], kind + x); assert.ok(brush(x, .5, 320).every(d => !d)); } // begins and ends as the plain picture
  for (const [kind, { sound, at }] of Object.entries(KINDS)) { // each brings its sound, its loudest moment where the picture wants it
    const g = T.fresh(10); T.cut(g, 5); T.cross(g, [1], kind, 1); const own = T.sounds(g).find(s => s.media);
    assert.equal(own.media, sound.media); assert.ok(Math.abs(own.start + sound.hit - (4.5 + at)) < 1e-6);
    T.cross(g, [1], kind, 1, true); assert.equal(T.sounds(g).length, 1);
  }
}
console.log('ok');

// however the model writes its choice, the emphasis is found
for (const keys of ['1 | đi sai đường', '1. **đi sai đường.**', '**1** | "Đi sai đường"', '1 | đi chậm là đi sai đường | đi sai đường', null]) {
  const said = ['đi chậm là đi sai đường', keys ?? 'I cannot', 'đi sai đường'];
  assert.equal((await direct(async () => said.shift(), 'x')).text, 'đi chậm là [đi sai đường]', 'choice written as ' + keys);
}

// colour: nothing set changes nothing, each control pulls its way, a .cube file is read
{
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.01), mid = [0.5, 0.4, 0.3];
  assert.ok(near(colour(mid, {}), mid) && !changes({}) && !changes({ curve: { all: [...STRAIGHT] } }), 'untouched colour');
  assert.ok(colour(mid, { bright: 50 })[0] > 0.5 && colour(mid, { temp: 50 })[0] > 0.5 && colour(mid, { temp: 50 })[2] < 0.3, 'brighter, warmer');
  assert.ok(near(colour(mid, { satur: -100 }), [0.415, 0.415, 0.415]), 'no saturation is grey');
  for (const [k, , min, max] of CONTROLS) if (min !== undefined) for (const v of [min, max]) assert.ok([[0, 0, 0], mid, [1, 1, 1]].every(c => colour(c, { [k]: v }).every(x => x >= 0 && x <= 1)), 'in range: ' + k);
  assert.ok(near(colour(mid, { hsl: [[0, 0, 0]] }), mid) && !near(colour(mid, { hsl: [[60, 0, 0], [60, 0, 0]] }), mid), 'HSL moves its hues');
  const invert = ['TITLE "x"', 'LUT_3D_SIZE 2', ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [1 - (i & 1), 1 - (i >> 1 & 1), 1 - (i >> 2)].join(' '))].join('\n');
  assert.ok(near(colour(mid, {}, parseCube(invert)), [0.5, 0.6, 0.7]) && near(colour(mid, { strength: 0 }, parseCube(invert)), mid), 'imported table and its strength');
  const gain = c => { const [r, , b] = colour(c, { vibrance: 100 }); return (r - b) / (c[0] - c[2]); };
  assert.ok(gain([0.45, 0.5, 0.55]) > gain([0.1, 0.4, 0.9]) && gain([0.45, 0.5, 0.55]) > gain([0.8, 0.6, 0.5]), 'vibrance: pale colours most, skin less');
  for (const k of ['bright', 'glare', 'contrast', 'highlight', 'shadow', 'white', 'black', 'fade']) for (const v of [-100, -40, 40, 100]) {
    const ramp = Array.from({ length: 101 }, (_, i) => colour([i / 100, i / 100, i / 100], { [k]: v })[0]);
    assert.ok(ramp.every((x, i) => !i || x >= ramp[i - 1] - 1e-9), `${k} ${v}: more light never turns darker`);
  }
  // what CapCut made of its chart with one slider at 50 or -50, here 100 and -100
  const grey = { bright: [0.522, 0.9], contrast: [0.696, 0.922], highlight: [0.522, 0.647], shadow: [0.263, 0.428], white: [0.349, 0.699], black: [0.522, 0.76], glare: [0.522, 0.753] };
  for (const [k, [x, y]] of Object.entries(grey)) assert.ok(Math.abs(colour([x, x, x], { [k]: 100 })[1] - y) < 0.02, 'as strong as in CapCut: ' + k);
  for (const [a, c, to] of [[{ satur: 92 }, [0.65, 0.2, 0.2], [0.98, 0.1, 0.11]], [{ temp: 100 }, [0.42, 0.54, 0.65], [0.85, 0.45, 0.14]], [{ temp: -100 }, [0.42, 0.54, 0.65], [0.31, 0.54, 0.98]], [{ tint: 100 }, [0.65, 0.65, 0.2], [0.74, 0.61, 0.21]], [{ glare: 98 }, [0.2, 0.65, 0.2], [0.29, 0.95, 0.27]]])
    assert.ok(colour(c, a).every((x, i) => Math.abs(x - to[i]) < 0.04), 'colours as in CapCut: ' + JSON.stringify(a));
  assert.ok(near(colour(mid, { lut: 'old' }, { size: 2, data: Uint8Array.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 0, 0, 0, 255, 255, 0, 255, 0, 255, 255, 255, 255, 255]) }), mid), 'a table of bytes from an earlier version');
  const path = { start: 1, step: 0.5, at: [0.5, 0.5], points: [[0.5, 0.5, 1], [0.7, 0.5, 2]] };
  assert.deepEqual([0, 1.25, 9].map(t => { const { x, w } = windowAt({ x: 0.6, y: 0.5, w: 40, h: 20, path }, t); return [x, w].map(v => Math.round(v * 100) / 100); }), [[0.6, 40], [0.7, 60], [0.8, 80]], 'a window that follows, dragged a little aside');
  assert.ok(changes({ log: { mode: 'on' } }) && changes({ ground: '#ffffff' }) && !changes({ log: { mode: '', ev: 5 } }), 'log and background');
  const red = { rgb: [0.8, 0.1, 0.1] };
  assert.ok(match(red.rgb, red) === 1 && match([0.45, 0.06, 0.06], red) > 0.9 && match([0.1, 0.2, 0.8], red) === 0 && match([0.5, 0.5, 0.5], red) === 0, 'a picked colour with its shadows, no other');
  assert.ok(match([0.88, 0.68, 0.58], { rgb: [0.67, 0.63, 0.65] }) < 0.1, 'a picked grey is not skin');
  assert.ok(skin([0.88, 0.68, 0.58]) > 0.9 && skin([0.42, 0.27, 0.2]) > 0.9 && skin([0.2, 0.4, 0.8]) === 0 && skin([0.9, 0.05, 0.05]) === 0 && skin([0.95, 0.95, 0.95]) < 0.6, 'skin of light and dark tone');
  assert.deepEqual(inTable({ glow: 5, glowSize: 3, blur: 1, bright: 2, lut: 'a', part: 'back' }), { bright: 2, lut: 'a' });
  assert.ok(changes({ glow: 5 }) && placed({ glow: 50 }).glowSize === 0.4 && !changes({ part: 'back' }) && limited({ part: 'back' }), 'a place alone changes nothing');
  assert.throws(() => parseCube('LUT_3D_SIZE 4\n0 0 0'), /cube/);
  assert.equal(cube({}, null, 2).join(), [0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1].join(), 'red changes fastest');
}
// layers: they stack in rows, move, copy and are applied in order
{
  const edit = T.fresh(10);
  T.addLayer(edit, 0, 10, { bright: 1 }); T.addLayer(edit, 2, 3, { bright: 2 });
  assert.deepEqual(edit.adjust.map(l => l.row), [0, 1], 'overlapping layers take two rows');
  assert.ok(!T.untouched(edit, 10), 'a layer is an edit');
  edit.main[0].color = { bright: 3 };
  assert.deepEqual(T.grades(edit).map(g => g.color.bright), [3, 1, 2], 'clip first, then rows');
  T.duplicate(edit, { lane: 'adjust', i: 1 });
  assert.equal(edit.adjust[2].row, 2);
  T.cut(edit, 5, { lane: 'adjust', i: 0 });
  assert.equal(edit.adjust.length, 4, 'a layer can be cut');
  assert.deepEqual(T.snap([1, 3], 0.95, [4], 0.1), [1, 4], 'an end snaps to a mark');
}
// a preset takes all adjustments to a video of another length
{
  const a = T.fresh(10), b = T.fresh(40);
  T.addLayer(a, 0, 10, { glow: 50, window: { shape: 'round', path: { points: [] } } }); T.addLayer(a, 5, 5, { bright: 9 });
  a.main[0].color = { satur: 20 }; a.music = [{ at: 0, from: 0, to: 10, media: 'm1', vol: 0.3, fall: 2 }]; a.loud = 1.4;
  const p = JSON.parse(JSON.stringify(presets.make(a, { style: 'story', autoZoom: true }, m => m === 'm1' ? 'song' : undefined)));
  T.addLayer(b, 0, 4, { bright: -50 });
  presets.wear(b, p);
  assert.deepEqual(b.adjust.map(l => [l.at, l.to, l.row, l.color]), [[0, 40, 0, { glow: 50, window: { shape: 'round' } }], [20, 20, 1, { bright: 9 }]], 'layers take their share, without the path of the old video');
  assert.deepEqual([b.main[0].color, b.loud, p.music, p.look], [{ satur: 20 }, 1.4, { sound: 'song', vol: 0.3, fall: 2 }, { style: 'story', autoZoom: true }]);
}
// the colours of a picture
{
  const grey = Array.from({ length: 400 }, (_, i) => Array(3).fill(0.1 + i / 500)), sky = Array.from({ length: 300 }, (_, i) => [0.4, 0.6 + i / 3000, 0.8]), face = Array.from({ length: 300 }, (_, i) => [0.8, 0.6 + i / 3000, 0.5]), from = [...grey, ...sky, ...face];
  const near = (a, b, d) => a.every((v, i) => Math.abs(v - b[i]) < d), through = (c, lut) => colour(c, { lut: 'x' }, lut);
  const same = likeness(from, from);
  for (const c of [[0.5, 0.5, 0.5], [0.4, 0.65, 0.8], [0.8, 0.65, 0.5]]) assert.ok(near(through(c, same), c, 0.02), `the same picture changes nothing: ${through(c, same)}`);
  const deep = likeness(from, [...grey, ...sky.map(([r, g, b]) => [r * 0.6, g * 0.8, b * 0.8]), ...face]), [r, , b] = through([0.4, 0.65, 0.8], deep);
  assert.ok(r < 0.36 && b < 0.76 && near(through([0.8, 0.65, 0.5], deep), [0.8, 0.65, 0.5], 0.08), 'a deeper sky, the same face');
  const dark = likeness(from, from.map(c => c.map(v => v * v)));
  for (let i = 1, was = -1; i <= 100; i++) { const [, g] = through(Array(3).fill(i / 100), dark); assert.ok(g >= was - 1e-3, 'more light never turns darker'); was = g; }
}
console.log('colour and layers ok');
// keyframes of the zoom go with their clip
{
  const e = T.fresh(10);
  assert.deepEqual(T.zooms(e), [], 'no keyframe, nothing to zoom');
  assert.ok(T.setKey(e, 2, 1) && T.setKey(e, 6, 2));
  const at = t => T.ramp(T.zooms(e), t);
  assert.deepEqual([at(0), at(2), at(4), at(6), at(9)], [1, 1, 1.5, 2, 2], 'straight between two keys, held outside');
  T.setKey(e, 6.05, 3);
  assert.equal(e.main[0].keys.length, 2, 'a key close by is changed, not added');
  T.cut(e, 4, null);
  assert.ok(Math.abs(at(3) - 1.5) < 0.01 && Math.abs(at(5) - 2.5) < 0.01, 'a cut does not change the move');
  T.remove(e, { lane: 'main', i: 0 });
  assert.ok(Math.abs(at(0) - 2) < 0.01 && T.keyTimes(e).length === 1, 'the keys of a removed part go with it');
  assert.ok(T.dropKey(e, 2) && T.dropKey(e, 2) === false);
}
console.log('keyframes ok');

// ---- a mask drawn with the finger ----
{
  const { thin, drawn, traced, lineArea, offLine } = await import('../color.js');
  const tall = 16 / 9, stroke = [...Array(41)].map((_, i) => [0.1 + i * 0.02, 0.6 + 0.08 * Math.sin(i / 40 * Math.PI)]);
  const few = thin(stroke, tall);
  assert.ok(few.length > 2 && few.length <= 10 && few[0] === stroke[0] && few.at(-1) === stroke.at(-1), 'a stroke becomes a few points, its ends kept');
  assert.equal(thin([[0, 0.5], [0.5, 0.5], [1, 0.5]], tall).length, 3, 'a straight stroke keeps a point to bend it by');
  assert.equal(drawn([[0.5, 0.5], [0.52, 0.5]], tall), null, 'a touch is not a line');
  const open = drawn(stroke, tall), ring = drawn([...Array(37)].map((_, i) => [0.5 + 0.2 * Math.cos(i * 10 * Math.PI / 180), 0.5 + 0.1 * Math.sin(i * 10 * Math.PI / 180)]), tall);
  assert.deepEqual([open.closed, ring.closed], [false, true]);
  const inside = (area, [x, y]) => area.reduce((odd, [ax, ay], i) => { const [bx, by] = area.at(i - 1); return ay > y !== by > y && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !odd : odd; }, false);
  const area = lineArea(open).map(([a, b]) => [a + open.x, b + open.y]);
  assert.deepEqual([[0.5, 0.9], [0.02, 0.9], [0.5, 0.3]].map(p => inside(area, p)), [true, true, false], 'an open line takes what is below it, out to the edges');
  const round = lineArea(ring).map(([a, b]) => [a + ring.x, b + ring.y]);
  assert.deepEqual([[0.5, 0.5], [0.05, 0.9]].map(p => inside(round, p)), [true, false], 'a closed one takes what is inside');
  const upright = lineArea({ points: [[0, -0.4], [0, 0.4]] });
  assert.deepEqual([[0.3, 0], [-0.3, 0]].map(p => inside(upright, p)), [true, false], 'right of an upright line');
  assert.deepEqual(traced([[0, 0], [1, 1]], false, true, 2).at(-1), [1, 1]);
  assert.ok(offLine([0.5, 0.6], [0, 0.5], [1, 0.5], tall) - 0.1 * tall < 1e-9);
  const { gradePlan } = await import('../grade.js'), { fresh, addLayer } = await import('../timeline.js'), edit = fresh(10);
  addLayer(edit, 0, 10, { bright: 20, window: { shape: 'line', w: 60, h: 40, turn: 0, soft: 10, ...open } });
  assert.deepEqual(gradePlan(edit).spans[0].window.points, lineArea(open), 'the phone gets the outline, not the few points');
  const kept = globalThis.localStorage, identity = btoa(String.fromCharCode(...Array.from({ length: 8 }, (_, i) => [0, 1, 2].map(k => (i >> k & 1) * 255)).flat()));
  globalThis.localStorage = { getItem: () => JSON.stringify({ mine: { size: 2, data: identity } }) };
  const table = fresh(10); addLayer(table, 0, 5, { lut: 'mine' }); addLayer(table, 5, 10, { lut: 'lost', bright: 10 });
  assert.deepEqual(gradePlan(table).spans.map(s => s.raw), [true, undefined], 'only under a table of their own do log colours stay as they are in the file');
  globalThis.localStorage = kept;
  console.log('drawn masks ok');
}
{
  const T = await import('../timeline.js'), edit = T.fresh(10);
  T.addLayer(edit, 0, 10, { bright: 20 });
  edit.over.push({ media: 'b', at: 2, from: 0, to: 3, vol: 1, color: { bright: 5 } });
  const all = [{ lane: 'over', i: 0 }, { lane: 'adjust', i: 0 }];
  T.hide(edit, all, true);
  assert.deepEqual([T.shots(edit).map(s => s.media), T.grades(edit), T.sounds(edit).map(s => s.media)], [[undefined], [], [undefined]], 'a hidden layer is neither seen nor heard');
  T.hide(edit, all, false);
  assert.equal(T.shots(edit).length, 3);
  T.hide(edit, [{ lane: 'main', i: 0 }], true);
  assert.deepEqual([T.shots(edit).filter(s => s.gap).length, T.sounds(edit).map(s => s.media), T.untouched(edit, 10)], [2, ['b'], false], 'a hidden clip is black and silent');
  console.log('hidden layers ok');
}
{
  const T = await import('../timeline.js'), edit = T.fresh(10);
  T.addLayer(edit, 0, 10, { bright: 5 });
  T.addLayer(edit, 0, 10, { window: { shape: 'round' } });
  T.addLayer(edit, 0, 10, { ground: '#000000' });
  const of = (kind, sel) => T.gradeTarget(edit, kind, sel, 3)?.i ?? null;
  assert.deepEqual([of(''), of('window'), of('back'), of('person')], [0, 1, 2, null], 'each panel finds its own layer');
  assert.deepEqual([of('window', { lane: 'main', i: 0 }), of('', { lane: 'adjust', i: 1 })], [1, 1], 'a clip without a mask is passed over, a chosen layer is taken');
  console.log('panels of one kind ok');
}
{ // the whole look as a .cube file for a camera app
  const { developed, cubeText, plainName, colour: paint, match: like } = await import('../color.js'), { wholeLook } = await import('../grade.js'), { fresh, addLayer } = await import('../timeline.js'), close = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < e);
  const swift = [0, 0, 0.113, 0.212, 0.346, 0.522, 0.718, 0.875, 0.963, 1]; // printed by ios/Log.swift on the Mac
  assert.ok(swift.every((v, i) => close(developed([i / 9, i / 9, i / 9], 'log'), [v, v, v], 0.0011)), 'log is developed as on the phone');
  assert.ok([0, 0.3, 0.7, 1].every(v => close(developed([v, v, v], 'wide'), [v, v, v], 0.001)), 'grey log stays as it was filmed');
  const edit = fresh(10), key = { rgb: [0.7, 0.3, 0.2], wide: 40 }, mid = [0.5, 0.42, 0.38];
  addLayer(edit, 0, 5, { log: { mode: 'on', ev: 20 } }); addLayer(edit, 0, 10, { contrast: 30, temp: 20, glow: 40 }); addLayer(edit, 0, 10, { key, satur: -60 }); addLayer(edit, 0, 10, { bright: -100, window: { shape: 'round' } }); addLayer(edit, 6, 10, { bright: 50 });
  const now = wholeLook(edit, 2, true), keyed = c => { const to = paint(c, { satur: -60 }), k = like(c, key); return c.map((v, i) => v + (to[i] - v) * k); }, a = paint(developed(mid, 'log', { ev: 0.2 }), { contrast: 30, temp: 20 });
  assert.ok(close(now.rule(mid), keyed(a), 1e-9), 'every layer in its order, a picked colour too');
  assert.deepEqual([now.left, now.log, now.empty], [['Glow', 'Mask'], true, false], 'what a table cannot hold is named');
  assert.ok(close(wholeLook(edit, 7, true).rule([0.4, 0.4, 0.4]), keyed(paint(paint([0.4, 0.4, 0.4], { bright: 50 }), { contrast: 30, temp: 20 })), 0.002), 'only the layers of that moment; log that was not developed stays grey');
  assert.equal(wholeLook(fresh(10), 2, true).empty, true);
  const text = cubeText(now.rule, 'Màu đẹp "1"'), read = parseCube(text), rows = text.trim().split('\n');
  assert.deepEqual([rows[0], rows[1], rows.length, read.size], ['TITLE "Mau dep -1"', 'LUT_3D_SIZE 33', 3 + 33 ** 3, 33], 'a file that camera apps read');
  let worst = 0, sum = 0, n = 0, seed = 7; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (; n < 4000; n++) { const l = 0.15 + 0.75 * any(), c = [0, 1, 2].map(() => Math.max(0, Math.min(1, l + 0.16 * (any() - 0.5)))), x = now.rule(c), y = paint(c, {}, read); for (let i = 0; i < 3; i++) { const d = Math.abs(x[i] - y[i]); worst = Math.max(worst, d); sum += d / 3; } }
  console.log(`whole look as a table ok: off by ${(sum / n * 255).toFixed(2)} on average, ${(worst * 255).toFixed(1)} at most of 255`);
  assert.ok(sum / n < 0.004, 'the file says the same as the app');
  assert.equal(plainName('Đêm/phố'), 'Dem-pho');
}
{ // the engine of light, against values of OpenColorIO and colour-science (test/colour-reference.json)
  const E = await import('../engine.js'), { readFileSync } = await import('node:fs'), ref = JSON.parse(readFileSync(new URL('./colour-reference.json', import.meta.url))), far = (a, b) => Math.max(...a.flat().map((v, i) => Math.abs(v - b.flat()[i])));
  for (const [k, want] of Object.entries(ref.matrices)) assert.ok(far(E.between(k, 'ap1'), want) < 1e-9, 'matrix ' + k);
  for (const k of ['rec709', 'srgb', 'log', 'cct']) ref.code.forEach((c, i) => assert.ok(far(E.toLight(c, k === 'rec709' ? 'plain' : k), ref.toAcescg[k][i]) < 1e-3 * Math.max(0.1, ...ref.toAcescg[k][i]), `${k} of ${c}`));
  ref.linear.forEach((x, i) => assert.ok(far(E.aces(x), ref.aces[i]) < 0.5 / 255, `ACES 2.0 of ${x}`));
  ref.oklabIn.forEach((x, i) => assert.ok(far(E.oklab(E.act(E.between('rec709', 'ap1'), x)), ref.oklab[i]) < 1e-4, 'OKLab'));
  assert.ok(far(E.adapt([1.0985, 1, 0.3558], [0.9505, 1, 1.0891], E.CAT16), ref.cat16) < 2e-3, 'CAT16');
  for (const [v, nits] of ref.pq) assert.ok(Math.abs(E.CODES.pq[0](v) / 0.9 * 203 - nits) < 1e-6); for (const [v, x] of ref.hlg) assert.ok(Math.abs(E.CODES.hlg[0](v) / 3.4 - x) < 1e-6);
  const kinds = ['plain', 'log', 'hlg'], some = [[0, 0, 0], [0.2, 0.2, 0.2], [0.5, 0.35, 0.3], [0.1, 0.6, 0.9], [1, 1, 1], [0.9, 0.95, 0.4]];
  for (const k of [...kinds, 'pq', 'srgb', 'p3', 'davinci', 'cct']) for (const c of some) assert.ok(far(E.graded({}, k)(c), c) < 1e-6, `${k}: nothing set changes nothing, ${c}`);
  const one = (p, x) => E.layer(p)(x), lum = x => E.stops ? 0 : x[0] * 0.2722287168 + x[1] * 0.6740817658 + x[2] * 0.0536895174, hueOf = x => { const [, a, b] = E.oklab(x); return Math.atan2(b, a) * 180 / Math.PI; }, chroma = x => { const [L, a, b] = E.oklab(x); return Math.hypot(a, b) / L; };
  assert.ok(far(one({ ev: 1.5 }, [0.1, 0.2, 3]), [0.1, 0.2, 3].map(v => v * 2 ** 1.5)) < 1e-12, 'a stop is a doubling of light, above white too');
  const skinny = [0.35, 0.22, 0.15], dials = { con: 40, toe: 30, sho: 60, hi: -50, lo: 50, wh: 30, bl: -40, sat: 60, vib: 50, hue: 90, lig: 20, den: 60, keep: 50, bands: E.BANDS.map(() => [40, 50, 20]), curves: { all: [[0, 0], [0.4, 0.5], [1, 1]], y: [[0, 0], [0.5, 0.4], [1, 1]], ls: [[0, 0.2], [1, 0.9]], ss: [[0, 0.5], [1, 1]] } };
  for (const g of [0, 0.001, 0.18, 1, 12]) { const y = one(dials, [g, g, g]); assert.ok(y.every(Number.isFinite) && far(y, [y[0], y[0], y[0]]) < 2e-3 * Math.max(1, y[0]), 'grey stays grey under every dial but those of balance'); }
  for (const c of [[-0.05, 0.3, 0.1], [0, 0, 0], [1e-9, 0, 0], [50, 0, 0], [12, 12, 0.001]]) assert.ok(one(dials, c).every(Number.isFinite), 'no light breaks it');
  assert.ok(Math.abs(hueOf(one({ hi: -100, lo: 100, wh: 50, bl: 50 }, skinny)) - hueOf(skinny)) < 1e-6, 'highlights and shadows leave the hue');
  const sat = one({ sat: 50 }, skinny); assert.ok(Math.abs(lum(sat) / lum(skinny) - 1) < 1e-5 && Math.abs(hueOf(sat) - hueOf(skinny)) < 1e-3 && Math.abs(chroma(sat) / chroma(skinny) - 1.5) < 1e-5, 'saturation leaves light and hue');
  assert.ok(chroma(one({ sat: 80, keep: 100 }, skinny)) < chroma(one({ sat: 80 }, skinny)) - 0.01, 'skin is spared');
  assert.ok(Math.abs(one({ con: 60 }, [0.18, 0.18, 0.18])[0] - 0.18) < 1e-9 && Math.abs(one({ con: 60, piv: 1 }, [0.36, 0.36, 0.36])[0] - 0.36) < 1e-9, 'contrast turns around its pivot');
  const warm = one({ kel: 60 }, [0.18, 0.18, 0.18]); assert.ok(warm[0] > warm[2] * 1.2 && Math.abs(lum(warm) - 0.18) < 1e-3, 'warmer, as bright as before');
  const [u, v] = [one({ tnt: 50 }, [0.18, 0.18, 0.18]), one({ tnt: -50 }, [0.18, 0.18, 0.18])]; assert.ok(u[1] < u[0] && v[1] > v[0], 'tint: magenta to the right, green to the left');
  for (const [p, name] of [[dials, 'all'], [{ con: 100 }, 'contrast'], [{ hi: -100, lo: 100 }, 'hi lo'], [{ hi: 100, lo: -100, wh: 100, bl: -100 }, 'lo hi']]) { let last = -1; for (let i = -140; i <= 60; i++) { const g = 0.18 * 2 ** (i / 15), y = lum(one(p, [g, g, g])); assert.ok(y >= last - 1e-9, `${name}: brighter light never turns darker`); last = y; } }
  for (const w of E.WHEELS) { const y = one({ wheels: { [w[0]]: [0.5, 0, 0, 0] } }, w[0] === 'dark' ? [0.01, 0.01, 0.01] : w[0] === 'bright' ? [2, 2, 2] : [0.18, 0.18, 0.18]); assert.ok(y[0] > y[1] * 1.005 && Math.abs(y[1] - y[2]) < 1e-9, `${w[1]}: pushed to red`); }
  const f = E.monotone([[0, 0], [0.3, 0.1], [0.35, 0.8], [1, 0.9]]); let last = 0; for (let i = 0; i <= 200; i++) { const y = f(i / 200); assert.ok(y >= last - 1e-12 && y <= 0.9 + 1e-12, 'a curve never overshoots'); last = y; }
  for (const [t] of E.TONES) { let last = -1; for (let i = 0; i <= 60; i++) { const g = 0.18 * 2 ** ((i - 40) / 4), y = E.toned([g, g, g], t, 12.03); assert.ok(y[0] >= last - 1e-4 && y[0] <= 1 && far(y, [y[0], y[0], y[0]]) < 3e-3, `tone mapping ${t}: steady and grey`); last = y[0]; } }
  const { developed, tableFor } = await import('../color.js'); assert.ok(some.every(c => far(E.shown({ tone: 'film' }, 'log', { ev: 0.3, warm: 0.2 })(c), developed(c, 'log', { ev: 0.3, warm: 0.2 })) < 2e-3), 'Film is the curve of Delog');
  // highlights and shadows by the neighbourhood: where that is the place itself, the same picture
  const p = { ev: 0.5, hi: -60, lo: 70, near: 100, sat: 20 }, [push, into, back] = E.gradedNear(p, 'log'); for (const c of some.slice(1)) assert.ok(far(back(into(c).map((v, i) => v + (push(c)[i] - 0.5) * 8 / 18)), E.graded(p, 'log')(c)) < 1e-6, 'the three tables make the one');
  // what a table of 33 points loses, both ways of looking between them
  const rule = E.graded({ ev: 0.7, con: 25, sat: 20, kel: 15, lo: 30 }, 'log'), n = 33, t = tableFor(rule, n); let tri = 0, tet = 0, worst = 0, seed = 5; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647, count = 3000;
  for (let i = 0; i < count; i++) {
    const l = 0.15 + 0.7 * any(), c = [0, 1, 2].map(() => Math.max(0, Math.min(1, l + 0.16 * (any() - 0.5)))), want = rule(c), at = c.map(v => v * (n - 1)), lo = at.map(v => Math.min(n - 2, Math.floor(v))), g = at.map((v, k) => v - lo[k]), get = (a, b, d) => { const k = ((lo[0] + a) + n * ((lo[1] + b) + n * (lo[2] + d))) * 4; return [t[k], t[k + 1], t[k + 2]]; };
    const a = [0, 0, 0], b = [0, 0, 0]; for (let k = 0; k < 8; k++) { const w = [0, 1, 2].reduce((w, j) => w * (k >> j & 1 ? g[j] : 1 - g[j]), 1); get(k & 1, k >> 1 & 1, k >> 2 & 1).forEach((v, j) => { a[j] += v * w; }); }
    let left = 1, s = [0, 0, 0]; for (const j of [0, 1, 2].sort((x, y) => g[y] - g[x])) { get(...s).forEach((v, q) => { b[q] += v * (left - g[j]); }); left = g[j]; s = s.with(j, 1); } get(...s).forEach((v, q) => { b[q] += v * left; });
    tri += far(a, want) / count; tet += far(b, want) / count; worst = Math.max(worst, far(a, want));
  }
  console.log(`engine ok: a table of 33 is off by ${(tri * 255).toFixed(2)} (trilinear, ${(worst * 255).toFixed(1)} at most), ${(tet * 255).toFixed(2)} (tetrahedral) of 255`);
  assert.ok(tri * 255 < 1);
  // in the plan, and in the file for the camera
  const { gradePlan, wholeLook, WATCH } = await import('../grade.js'), { fresh, addLayer } = await import('../timeline.js'), { match, boxArea, parseCube, colour } = await import('../color.js'), edit = fresh(10);
  addLayer(edit, 0, 10, { pro: { ev: 1, near: 50, lo: 40, nc: 30 }, window: { shape: 'box', x: 0.5, y: 0.5, w: 40, h: 20, turn: 0, soft: 10, op: 'sub', also: [{ shape: 'round', x: 0.5, y: 0.5, w: 60, h: 40, turn: 0, soft: 40 }] }, cover: 60 }); addLayer(edit, 0, 10, { pro: { sat: 20 } }); addLayer(edit, 0, 10, { space: { tone: 'aces' }, contrast: 10 });
  const plan = gradePlan(edit, null, true, ['plain', 'log']), [a, b, c] = plan.lights;
  assert.deepEqual([plan.lights.length, plan.spans.length, a.quiet, a.cover, a.window.points.length, a.window.also[0].w, Object.keys(a.near), a.near.log.length, Object.keys(b.pro), Object.keys(c.shown)], [3, 1, [0, 0.3], 0.6, 4, 0.6, ['plain', 'log'], 3, ['plain', 'log'], ['plain', 'log']]);
  assert.ok(plan.lights.flatMap(l => [...Object.values(l.pro || {}), ...Object.values(l.shown || {}), ...Object.values(l.near || {}).flat()]).every(k => plan.cubes[k]), 'every table is there');
  const look = wholeLook(edit, 1, true); assert.ok(far(look.rule([0.5, 0.5, 0.5]), colour(E.shown({ tone: 'aces' }, 'log')(E.graded({ sat: 20 }, 'log')([0.5, 0.5, 0.5])), { contrast: 10 })) < 1e-9); assert.deepEqual(look.left, ['Mask']);
  const old = fresh(10); addLayer(old, 0, 10, { contrast: 20 }); assert.ok(!('lights' in gradePlan(old)), 'an edit without the engine is sent as before');
  assert.ok(match([0.2, 0.2, 0.2], { light: [0, 40] }) === 1 && match([0.9, 0.9, 0.9], { light: [0, 40] }) === 0, 'by light'); assert.ok(far(boxArea({ w: 50, h: 50, turn: 90 })[0], [0.25 * 16 / 9, -0.25 * 9 / 16]) < 1e-9, 'a turned box keeps its sides');
  assert.deepEqual([WATCH.clip([1, 0.5, 0.5]), WATCH.clip([0, 0, 0])], [[1, 0.1, 0.1], [0.1, 0.3, 1]]);
  const one1 = parseCube('LUT_1D_SIZE 3\n0 0 0\n0.25 0.5 0.75\n1 1 1\n'); assert.ok(far(colour([0.5, 0.5, 0.5], {}, one1), [0.25, 0.5, 0.75]) < 1e-3, 'a LUT of three curves');
  const S = await import('../scopes.js'), seen = S.count([255, 255, 255, 255, 0, 0, 0, 255, 128, 128, 128, 255, 200, 10, 10, 255]); assert.deepEqual([seen.high, seen.low, seen.r[200], seen.y[128]], [0.25, 0.25, 1, 1]); assert.ok(far(S.chromaOf(0.5, 0.5, 0.5), [0, 0]) < 1e-12);
  console.log('engine in the plan ok');
}
{ // advice from a chat: what the prompt offers exists, and only that can come back
  const A = await import('../advice.js'), { colour, developed, CONTROLS, PLACED } = await import('../color.js'), E = await import('../engine.js'), { gradePlan } = await import('../grade.js');
  const named = A.DIALS.filter(d => !/^(hsl|pro_hsl|wheels)\./.test(d.path)).map(d => d.path); assert.deepEqual(named.toSorted(), Object.keys(A.MEANS).toSorted(), 'every dial is explained, and nothing else');
  for (const [k, , min, max] of CONTROLS.filter(c => c[2] !== undefined)) { const d = A.DIALS.find(d => d.path === (PLACED.includes(k) ? 'effects.' : 'basic.') + k); assert.deepEqual([d.min, d.max], min < 0 ? [min / 2, max / 2] : [min, max], `${k}: the numbers of the panel`); }
  for (const d of A.DIALS) for (const v of [d.max, d.min]) { const c = {}; d.put(c, v); assert.equal(d.of(c), v, d.path); d.put(c, 0); assert.equal(d.of(c), 0); if (!d.path.startsWith('delog.')) assert.deepEqual(c, {}, `${d.path}: at rest it is not kept`); }
  // the dials go where the prompt says
  const turned = (path, v, rgb = [0.4, 0.4, 0.4]) => { const c = {}; A.DIALS.find(d => d.path === path).put(c, v); return path.startsWith('delog.') ? developed(rgb, 'log', { [path.slice(6)]: v / 100 }) : c.pro ? E.graded(c.pro, 'plain')(rgb) : colour(rgb, c); }, sum = c => c[0] + c[1] + c[2];
  for (const p of ['pro.ev', 'pro.lig', 'pro.lo', 'basic.bright', 'basic.shadow', 'basic.glare', 'basic.white', 'basic.black', 'basic.highlight', 'delog.ev']) assert.ok(sum(turned(p, A.DIALS.find(d => d.path === p).max / 2)) > sum(turned(p, 0)) && sum(turned(p, A.DIALS.find(d => d.path === p).min / 2)) < sum(turned(p, 0)), `${p}: up is brighter`);
  for (const p of ['pro.hi', 'pro.wh']) assert.ok(sum(turned(p, 50, [0.9, 0.9, 0.9])) > sum(turned(p, -50, [0.9, 0.9, 0.9])), `${p}: up is brighter`);
  for (const p of ['pro.kel', 'basic.temp', 'delog.warm']) { const a = turned(p, 40), b = turned(p, -40); assert.ok(a[0] > a[2] && b[0] < b[2], `${p}: up is warm`); }
  for (const p of ['pro.tnt', 'basic.tint', 'delog.green']) { const a = turned(p, 40), b = turned(p, -40); assert.ok(a[1] < a[0] && a[1] < a[2] && b[1] > b[0] && b[1] > b[2], `${p}: up is pink, down is green`); }
  { const red = turned('wheels.mid.x', 50), cyan = turned('wheels.mid.x', -50), lime = turned('wheels.mid.y', 50), blue = turned('wheels.mid.y', -50); assert.ok(red[0] > red[1] && cyan[0] < cyan[1] && lime[1] > lime[2] && blue[2] > blue[1], 'the wheels push where the prompt says'); }
  // the words
  const delog = { log: { mode: 'on', bite: 15 }, pro: { ev: 1 }, lut: 'Phim' }, other = { window: {}, bright: 10 }, frames = [{ time: '0:04.0', ...A.stateOf({ kind: 'log' }, [delog]) }], words = A.promptText({ wish: 'Da tự nhiên', frames, color: delog, others: A.besides(delog, [delog, other]) });
  for (const part of ['Da tự nhiên', 'ĐÃ CHUYỂN sang Rec.709', 'pro.ev = 1', 'delog.bite = 15', '1 mask', 'LUT “Phim”', A.SCHEMA]) assert.ok(words.includes(part), part); for (const d of A.DIALS) assert.ok(/hsl\./.test(d.path) || words.includes(d.path.split('.').at(-1)), d.path);
  assert.ok(!A.promptText({ wish: 'x', frames, color: {} }).includes('"delog":'), 'the dials of Delog are offered only while it is on');
  // a picture whose colours are wanted, and the turns after the first
  const flat = (r, g, b, n = 200) => Array.from({ length: n }, () => [r, g, b]), numbers = A.measured([...flat(0.1, 0.1, 0.1), ...flat(0.9, 0.5, 0.2), ...flat(0.8, 0.8, 0.8)]);
  for (const part of ['phần tối 26 26 26', 'phần giữa 230 128 51', 'phần sáng 204 204 204', 'màu chính: cam 33%']) assert.ok(numbers.includes(part), `${part}: ${numbers}`); assert.ok(A.measured(flat(0.5, 0.5, 0.5, 400)).endsWith('gần như không màu')); assert.equal(A.measured(flat(1, 0, 0, 9)), '');
  const model = { numbers }, first = A.promptText({ wish: '', model, frames: [{ ...frames[0], numbers }], color: {} }); for (const part of ['Giống màu của ảnh mẫu', '- MẪU. Số đo: độ sáng', 'Khung 1, lúc 0:04.0', 'nhiều lượt']) assert.ok(first.includes(part), part); assert.ok(!words.includes('MẪU'), 'no model, no word of one');
  const second = A.nextText({ turn: 2, say: 'Da còn đỏ', wish: 'Ấm', model, frames, color: delog, others: ['LUT “Phim”'] }); for (const part of ['Lượt 2', 'Da còn đỏ', 'Ấm', 'MẪU', 'pro.ev = 1', 'delog.bite = 15', 'LUT “Phim”', A.SCHEMA, 'đã đạt']) assert.ok(second.includes(part), part);
  for (const t of [words, first, second, A.nextText({ turn: 3, wish: 'Ấm', frames, color: {} })]) assert.ok(!/undefined|NaN|\[object|\$\{/.test(t), 'no holes in the words');
  assert.deepEqual([A.readAdvice(`{"schema":"${A.SCHEMA}","note":"Đã đạt"}`, {})].map(r => [r.changes, r.errors, r.note]), [[[], [], 'Đã đạt']], 'a chat may say that it is done');
  const sample = words.slice(words.lastIndexOf('{\n  "schema"')), own = A.readAdvice(sample, delog); assert.deepEqual([own.fatal, own.errors, own.changes.length], [undefined, [], 5], 'the sample in the prompt is itself valid');
  assert.deepEqual([[{ kind: 'log' }, []], [{ kind: 'log' }, [delog]], [{ kind: 'log' }, [{ lut: 'a' }]], [{ kind: 'plain' }, []], [{ kind: 'plain' }, [delog]], [{ kind: 'plain', still: true }, [delog]], [{ kind: 'plain', mixed: true }, [delog]], [{ kind: 'hlg' }, []], [{ kind: 'log' }, [{ space: { tone: 'aces' } }]]].map(a => A.stateOf(...a).state), ['log', 'rec709', 'unknown', 'plain', 'rec709', 'plain', 'plain', 'rec709', 'rec709']);
  // what comes back
  const good = A.readAdvice('Đây nhé:\n```json\n{"schema":"capnhanh-color/1","note":"Ấm hơn","pro":{"ev":0.52,"kel":20,"con":0},"basic":{"bright":-5},"hsl":{"orange":{"sat":10}},"wheels":{"dark":{"x":-20,"y":-10}}}\n```', {});
  assert.deepEqual([good.errors, good.changes.map(c => [c.dial.path, c.from, c.to]), good.rounded.length, good.note], [[], [['pro.ev', 0, 0.5], ['pro.kel', 0, 20], ['basic.bright', 0, -5], ['hsl.orange.sat', 0, 10], ['wheels.dark.x', 0, -20], ['wheels.dark.y', 0, -10]], 1, 'Ấm hơn']);
  const layer = { lut: 'Phim', strength: 60, curve: { all: [0, .2, .5, .8, 1] }, pro: { curves: { y: [[0, 0], [1, .9]] }, kel: 5 }, log: { mode: 'on', ev: 10 } }, before = structuredClone(layer); A.wearAdvice(layer, good.changes);
  assert.deepEqual(layer, { ...before, bright: -10, hsl: Array.from({ length: 8 }, (_, i) => [0, i === 1 ? 10 : 0, 0]), pro: { ...before.pro, ev: 0.5, kel: 20, wheels: { dark: [-0.2, -0.1, 0, 0] } } }, 'only the dials that were told; the table, the curves and Delog stay');
  for (const [text, why] of [['', 'Chưa có gì'], ['xin chào', 'Không thấy JSON'], ['{"pro":{"ev":1}', 'thiếu dấu đóng ngoặc'], ['{"pro":{"ev":1,}}', 'thừa dấu phẩy'], ['{“pro”:{"ev":1}}', 'ngoặc kép cong'], ['{"pro":{"ev":1} // sáng\n}', 'ghi chú'], ['{"pro" {"ev":1}}', 'dấu hai chấm'], ['{"schema":"khac/2"}', 'khac/2']]) assert.ok(A.readAdvice(text).fatal?.includes(why), `${text}: ${A.readAdvice(text).fatal}`);
  const bad = A.readAdvice(JSON.stringify({ pro: { ev: 9, con: '10', glowy: 3, kel: null, vib: 10 }, mask: { x: 1 }, window: 1, basic: [1], hsl: { orange: 5, teal: { sat: 1 } }, delog: { ev: 5 }, wheels: { mid: { x: 90, y: 90 } }, __proto__x: 1 }), {});
  assert.deepEqual(bad.changes.map(c => c.dial.path), ['pro.vib'], 'what is right can still be used'); for (const part of ['9 vượt giới hạn, chỉ nhận từ -5 đến 5', 'phải là số, đang là chuỗi "10"', 'pro.glowy: app không có thông số', 'pro.kel (Nhiệt độ): phải là số', 'mask: app không có nhóm', 'window: app không có', 'basic: phải là một nhóm', 'hsl.orange: phải là một nhóm', 'hsl.teal', 'chỉ dùng được khi Delog', 'ngoài vòng tròn']) assert.ok(bad.errors.some(e => e.includes(part)), `${part}: ${bad.errors.join(' | ')}`);
  assert.equal(A.readAdvice('{"basic":{"bright":1e999}}').errors.length, 1); assert.deepEqual(A.readAdvice('{"pro":{"ev":0}}', {}).changes, []);
  // the same plan goes to the preview and the export, and a saved project gives it again
  const edit = T.fresh(10); T.addLayer(edit, 0, 10, { window: { shape: 'round', x: .5, y: .5, w: 50, h: 50, turn: 0, soft: 20 }, bright: 20 }); T.addLayer(edit, 0, 10, {}); const mask = JSON.stringify(edit.adjust.find(l => l.color.window)), at = T.gradeTarget(edit, '', null, 1); A.wearAdvice(at.p.color, good.changes);
  assert.equal(JSON.stringify(edit.adjust.find(l => l.color.window)), mask, 'a mask is not touched'); assert.deepEqual(gradePlan(JSON.parse(JSON.stringify(edit)), null, false, ['plain', 'log']), gradePlan(edit, null, false, ['plain', 'log']), 'saved and opened again: the same colours');
  console.log('advice from a chat ok: ' + A.DIALS.length + ' dials');
}
