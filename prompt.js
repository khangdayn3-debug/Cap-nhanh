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

/** Plans a transcript with ask(system, text). Returns { text }: one screen per line, [emphasis] in brackets. */
export async function direct(ask, text) {
  const screens = (await ask(SCREENS, text)).split('\n').map(s => s.trim()).filter(Boolean);
  const answer = await ask(KEYS, screens.map((s, i) => `${i + 1}. ${s}`).join('\n'));
  for (const [, n, phrase] of answer.matchAll(/^\s*(\d+)\s*\|\s*(.+?)\s*$/gm)) {
    const s = screens[n - 1] || '', at = s.toLowerCase().lastIndexOf(phrase.toLowerCase()); // the point of a phrase is usually at its end
    if (at >= 0) screens[n - 1] = `${s.slice(0, at)}[${s.slice(at, at + phrase.length)}]${s.slice(at + phrase.length)}`;
  }
  return { text: screens.join('\n') };
}
