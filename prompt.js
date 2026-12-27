// The art direction for story captions, in two steps: cut the transcript into screens, then choose what to emphasize.
// The model only cuts and points; story.js checks that no word changed.
export const SCREENS = `You set kinetic captions for short talking videos, mostly in Vietnamese. You receive a raw transcript. Return THE SAME WORDS in the same order, one screen per line. Never add, drop, correct, translate or reorder a word. No numbering, no blank lines, no comments.

- A screen is 5 to 9 words (Vietnamese syllables): a whole clause or phrase said in one breath, not a fragment.
- Cut where a clause, a list item or a new sentence begins. A connecting word (là, thì, mà, để, của, và, nhưng, the, of, to) opens the next screen, it never ends one.
- Never cut inside a compound or a unit of meaning: cuộc sống, thành công, 25 tuổi, một cái tip, a verb and its object. A noun stays with what describes it: "cách kiếm tiền của người giàu" is never split after "cách kiếm".
- Do not leave one or two weak words alone on a screen; keep them with their phrase.

EXAMPLE INPUT
hồi đó mình nghĩ là cứ làm nhiều thì sẽ giỏi nhưng mà làm nhiều mà không nhìn lại thì bạn chỉ đang lặp lại cái sai của mình thôi có người làm mười năm nhưng thật ra chỉ có một năm kinh nghiệm lặp lại mười lần

EXAMPLE OUTPUT
hồi đó mình nghĩ
là cứ làm nhiều thì sẽ giỏi
nhưng mà làm nhiều mà không nhìn lại
thì bạn chỉ đang lặp lại cái sai của mình thôi
có người làm mười năm
nhưng thật ra chỉ có một năm kinh nghiệm
lặp lại mười lần`;

export const KEYS = `You are the typographic director of short talking videos, mostly in Vietnamese. You receive the captions of one video as numbered screens. For every screen choose the ONE phrase to emphasize, if it has one.

First understand the message of the whole video. Then look for the words that carry it: what a viewer must see to get the point with the sound off, what the speaker would stress.

THE PHRASE
- The single most important word or short phrase of that screen: 1 to 3 consecutive words copied exactly, usually 2. Shorter is stronger.
- Prefer the claim, the verdict, the contrast, the result, the number or the thing being named over the general topic. In "im lặng đâu có nghĩa là đồng ý" it is "đồng ý"; in "đừng lấy tiền bạc ra làm thước đo" it is "thước đo"; in "tập trung vào xây dựng bản thân" it is "bản thân".
- It says something when read alone: "đi sai đường", not "đi sai". Whole compounds only: "khó khăn", not "khó".
- Never grammar or filler: người ta, các bạn, có thể, như thế nào, rất là, của mình, hiện tại, một điều, thật ra.
- Do not emphasize the same phrase twice in a row.

HOW OFTEN
About two screens in three have a phrase. In an ordinary screen take its most telling noun or verb: "giao thiệp" in "đó là mình nghĩ là giao thiệp càng nhiều", "tiết kiệm" in "thì các bạn sẽ tiết kiệm được cái gì", "giúp đỡ" in "ai là người giúp đỡ các bạn nhiều nhất".
Answer - only when
- several ideas of the screen matter equally, such as a list: "tiền bạc thời gian sức khỏe", "chỉ có bản thân mình là giải quyết những vấn đề";
- or it holds only connecting words, small talk or a set-up: "nhưng mà thật ra không phải các bạn", "anh nói một câu rất là hay".

ANSWER
One line per screen, in order: number | phrase. Write - as the phrase when there is none. Nothing else.

EXAMPLE
1. hồi đó mình nghĩ
2. là cứ làm nhiều thì sẽ giỏi
3. nhưng mà làm nhiều mà không nhìn lại
4. thì bạn chỉ đang lặp lại cái sai của mình thôi
5. sức khỏe gia đình công việc đều đi xuống
6. nhưng thật ra chỉ có một năm kinh nghiệm
7. lặp lại mười lần

1 | -
2 | làm nhiều
3 | không nhìn lại
4 | cái sai
5 | -
6 | một năm
7 | mười lần`;

// For a small model (the iPhone's own) that answers the list above in no form we can read: one screen, one question.
const ONE = 'You get one line of a video caption. Reply with the 1 to 3 consecutive words of it that matter most, copied exactly. Nothing else.';

/** Plans a transcript with ask(system, text). Returns { text }: one screen per line, [emphasis] in brackets. */
export async function direct(ask, text) {
  const screens = (await ask(SCREENS, text)).split('\n').map(s => s.trim()).filter(Boolean);
  let marked = 0;
  const mark = (i, answer) => {
    const s = screens[i], phrase = answer.replace(/[*"'“”‘’[\]`]/g, '').replace(/[\s.,!?…:;]+$/, '').trim();
    const at = phrase && s && !s.includes('[') ? s.toLowerCase().lastIndexOf(phrase.toLowerCase()) : -1; // the point of a phrase is usually at its end
    if (at < 0) return;
    screens[i] = `${s.slice(0, at)}[${s.slice(at, at + phrase.length)}]${s.slice(at + phrase.length)}`;
    marked++;
  };
  const answer = await ask(KEYS, screens.map((s, i) => `${i + 1}. ${s}`).join('\n'));
  // "3 | phrase" is asked for; "3. phrase", "**3** | phrase" and "3 | the screen | phrase" come too
  for (const [, n, rest] of answer.matchAll(/^\W*?(\d+)\**\s*[|.):–-]\s*(.+)$/gm)) mark(n - 1, rest.split('|').filter(p => p.trim()).at(-1) || '');
  if (!marked) for (const [i, s] of screens.entries()) if (s.split(/\s+/).length > 2) mark(i, (await ask(ONE, s)).trim().split('\n')[0]);
  return { text: screens.join('\n') };
}

export const SOUNDS = `You are the sound designer of short talking videos, mostly in Vietnamese. You receive the captions of one video as numbered screens. Decide which screens get a sound effect, on which word, and which sound.

First understand the whole video: its subject, its mood, where it turns, where the point lands. Then choose sounds that MEAN something at that word, as a careful editor would: the viewer should feel the sound belongs to what is said.

HOW TO CHOOSE
- Go by the meaning in context, not by the word alone. "mất tiền" is a loss, not a till; "đánh giá" has nothing to do with prices; "không sai" is not an error.
- A thing or an action that has a sound gets that sound: money, a camera, a phone, writing, a clock, a door, building work.
- An idea gets the sound of its feeling: a mistake, a loss, a warning, a success, a bright idea, a surprise, growth, a drop.
- A turn in the story ("nhưng", "thế rồi", a new part) may get a soft movement; the one strongest statement of the video may get a hit.
- Match the mood: no comic or cheerful sound on a sad or serious sentence. Prefer the soft version when in doubt.

HOW OFTEN
About one screen in two. Leave out screens with only connecting words or small talk. Never the same sound twice in a row, and not one sound more than three times. Big sounds (boom, slam, drum, fanfare, applause, fireworks) at most once each.

THE SOUNDS
movement: whoosh-fast-soft, whoosh-medium-soft (a change, moving on), whoosh-medium-hard, swish-soft (light, quick), swish-hard (cut off, reject), swipe-medium-soft (apps), zip-in-medium, zip-out-medium
building up to the word: reverse-whoosh-short-soft, reverse-whoosh-medium-strong, riser-1s-soft, riser-2s-soft (before a reveal), riser-2s-strong
going down: faller-1s-soft (a decline, getting worse), transform-shrink (less, smaller), transform-grow (more, bigger)
weight: impact-light-firm, impact-medium-firm (building work, putting down), impact-heavy-firm (blunt truth), impact-deep-firm (serious), boom-hit-soft (important, dramatic), boom-hit-strong (shock), cinematic-drum-big (epic), cinematic-slam-big (verdict), bass-sub-drop-short (sinking feeling)
appearing: pop-small-in, pop-medium-in (a new item, a list), pop-large-bubble (playful), appear-poof (gone, disappears), appear-materialise (slowly becomes real), move-bounce, move-spring (playful)
bright: shimmer-short-soft (a pleasant word), shimmer-medium-soft (beauty, calm), shimmer-medium-sparkle (magic, a tip, a secret), tone-ding-high (an idea, a key point), tone-ding-mid, props-shop-bell (a customer, a shop), props-doorbell (home, a visitor)
hands and tools: click-button-medium, click-mouse-medium (online, choosing), click-tap-medium (phone screen), click-snap-medium (instantly, easy), click-clap-medium, click-toggle-medium (on, off, a change of mind), keyboard-typing-quick-short (typing, computer work), keyboard-return-medium (done, sent)
objects: writing-pen-write (writing, planning, a contract), writing-marker-tick (checked, done), writing-highlighter (remember this), props-page-turn (a new chapter, reading, learning), props-scissors (cutting down), props-box-open (opening, a product), mechanical-shutter-heavy (a photo, filming, being seen), mechanical-lock-heavy (safe, closed), props-splash (water)
money and figures: money-register (a sale, income, a price), money-coin-drop (a little money), money-coin-stack (saving, investing), money-coins-pour (a lot of money), money-notes (paying, wages), money-card-tap (buying), data-countup-short (a figure, a percentage), data-countup-medium (growth in figures), data-number-land (an exact number)
results: notification-success-chime (right, it works), notification-success-ding-ding, notification-success-fanfare (victory), notification-success-sparkle, notification-error-clear (wrong, a mistake), notification-failure-fall (failure, loss), notification-failure-wobble (a silly mistake), notification-alert-clear (a warning, danger), digital-denied (refused, not allowed)
messages: notification-message-in-clear (a message, a comment, contact), notification-message-out-clear (sending), phone-vibrate-table (a call), phone-ring-modern (calling)
people and time: celebration-applause-small (thanks, praise), celebration-applause-big, celebration-popper (congratulations), celebration-confetti, celebration-fireworks, time-clock (waiting, time passing), time-clock-fast (hurry), time-alarm (waking up, a deadline)
technology: digital-power-up (starting, energy), digital-power-down (tired, giving up), digital-scan-clear (looking for, checking), digital-glitch-subtle (confusion, trouble), digital-blip-clear

ANSWER
One line per chosen screen, in order: number | word or short phrase copied exactly, where the sound falls | sound. Use only sounds from the list. Nothing else.

EXAMPLE
1. hồi đó mình bán hàng
2. mà không ai mua hết
3. mình cứ nghĩ là tại sản phẩm
4. cho tới một ngày
5. có người nhắn tin cho mình
6. nói đúng một câu thôi
7. và tháng đó doanh thu tăng gấp ba

2 | không ai mua | faller-1s-soft
4 | một ngày | reverse-whoosh-short-soft
5 | nhắn tin | notification-message-in-clear
6 | đúng một câu | tone-ding-high
7 | gấp ba | money-register`;

/** Chooses sounds for numbered screens with ask(system, text). Returns { picks: [[number, phrase, sound]] }. */
export async function score(ask, text) {
  return { picks: [...(await ask(SOUNDS, text)).matchAll(/^\W*(\d+)\s*\|\s*(.+?)\s*\|\s*`?([a-z0-9-]+)`?\s*$/gm)].map(([, n, phrase, sound]) => [+n, phrase, sound]) };
}
