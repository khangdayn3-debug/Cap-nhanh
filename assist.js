// The tab that asks an AI for colours by way of the user: pictures and words go out through the clipboard, JSON comes back the same way. Nothing here goes online.
import { limited, logged } from './color.js';
import { promptText, nextText, measured, readAdvice, wearAdvice, stateOf, besides, shownNumber, STATES } from './advice.js';

const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const MOST = 4; // pictures a chat is asked to look at
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const opened = async url => { const img = new Image(); img.src = url; await img.decode(); return img; };
function shrunk(img, most) {
  const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight)), c = make('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.92);
}
/** Pictures in a row, or one under the other when they lie, each with its name below; at most `most` points long. */
function drawn(images, names, most) {
  const first = images.at(-1), wide = first.naturalWidth > first.naturalHeight, strip = 68, gap = 12, side = 1000; // all as high as each other, or as wide
  const sizes = images.map(i => wide ? [side, side * i.naturalHeight / i.naturalWidth] : [side * i.naturalWidth / i.naturalHeight, side]), sum = k => sizes.reduce((s, x) => s + x[k], 0);
  const [w, h] = wide ? [side, sum(1) + sizes.length * strip + gap * (sizes.length - 1)] : [sum(0) + gap * (sizes.length - 1), side + strip], k = Math.min(1, most / Math.max(w, h));
  const c = make('canvas'), x = c.getContext('2d'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.font = '600 46px -apple-system, sans-serif'; x.textBaseline = 'middle';
  let at = 0;
  images.forEach((img, i) => {
    const [a, b] = sizes[i], [l, t] = wide ? [0, at] : [at, 0];
    x.drawImage(img, l, t, a, b);
    x.fillStyle = '#fff'; x.fillText(names[i], l + 10, t + b + strip / 2, a - 20);
    at += (wide ? b + strip : a) + gap;
  });
  return c.toDataURL('image/jpeg', 0.92);
}

/**
 * `color()`, `set(fn)`, `done()`: those of the panel; `where()`: the name of the layer being adjusted; `time()`; `at(t)`: the colours that work at t; `source(t)`: what is filmed there, see stateOf(), or null;
 * `frame()`: the picture on show with its adjustments and its moment, { t, url }, or null; `copy({ text } or { pictures })`, `save(pictures)`; `undo()`; `id()`: of the project;
 * `seek(t)`; `points(url)`: some thousand colours of a picture.
 */
export function makeAssist(root, { color, set, done, where, time, at, source, frame, copy, save, undo, id, seek, points }) {
  const $ = s => root.querySelector(s), wish = $('#ai-wish'), answer = $('#ai-json'), out = $('#ai-out'), say = $('#ai-say');
  let model = null, turn = 1, asked = null; // the picture whose colours are wanted, { url, numbers }; the turn of the chat; what its last message was about
  let frames = [], owner = null, told = '', worn = null, read = false; // told: the state the user chose; worn: the colours an advice has just made; read: what was pasted has been checked
  wish.value = localStorage.getItem('ai-wish') || ''; // iOS may end the app while the chat is in front
  wish.oninput = () => { try { localStorage.setItem('ai-wish', wish.value); } catch { /* only for comfort */ } };
  const print = t => JSON.stringify(at(t)), old = f => f.look !== print(f.t), tell = (text, bad) => { $('#ai-note').textContent = text; $('#ai-note').classList.toggle('error', !!bad); $('#ai-note').hidden = !text; };
  /** What keeps the adjustments of a place from being touched. */
  const barred = () => limited(color()) ? 'Lớp đang chỉnh là mask, tách người hoặc đang hút màu. Trợ lý chỉ chỉnh màu cả hình: bỏ chọn lớp này, hoặc bấm + Lớp để tạo lớp mới.' : '';
  const stateAt = t => { const s = source(t), own = s && stateOf(s, at(t)); return own && told ? { state: told, why: 'người dùng tự chọn' } : own; };

  async function busy(button, work) {
    button.disabled = true;
    try { await work(); } catch (e) { tell(e.message, true); } finally { button.disabled = false; show(); }
  }
  $('#ai-take').onclick = e => busy(e.currentTarget, async () => {
    const mine = id();
    if (!source(time())) return tell('Chỗ này của timeline không có hình. Kéo tới một cảnh rồi lấy lại.', true);
    tell('Đang lấy khung hình…');
    const shot = await frame();
    if (id() !== mine) return;
    if (!shot) return tell('Chưa lấy được khung hình. Chờ hình hiện ra rồi thử lại.', true);
    const own = await kept(shot);
    frames = [...frames.filter(f => Math.abs(f.t - own.t) > 0.05), own].sort((a, b) => a.t - b.t);
    tell('');
  });
  const kept = async ({ t, url }) => ({ t, url, look: print(t), numbers: measured(await points(url)) });
  /** The same moments once more, as they look now: the next turn of the chat. */
  const again = button => busy(button, async () => {
    const mine = id(), back = time(), fresh = [];
    tell('Đang chụp lại khung hình…');
    try { for (const f of frames.filter(f => source(f.t))) {
      seek(f.t);
      const shot = await frame();
      if (id() !== mine) return;
      if (!shot) throw new Error(`Chưa chụp lại được hình lúc ${clock(f.t)}. Chờ hình hiện ra rồi thử lại.`);
      fresh.push(await kept(shot));
    } } finally { if (id() === mine) seek(back); }
    frames = fresh;
    if (asked?.fresh) { turn++; asked.fresh = false; say.value = ''; } // what was sent before is answered by now
    worn = null; read = false; answer.value = '';
    tell(turn > 1 ? 'Đã chụp lại. Gửi ảnh và prompt của lượt này vào đúng cuộc trò chuyện cũ.' : '');
  }).then(() => { if (turn > 1) $('#ai-frames').scrollIntoView({ block: 'nearest' }); });
  $('#ai-again').onclick = e => again(e.currentTarget);
  $('#ai-restart').onclick = () => { turn = 1; asked = null; say.value = ''; tell('Lượt tới là prompt đầy đủ, dùng cho một cuộc trò chuyện mới.'); show(); };
  $('#ai-model-pick').onclick = () => $('#ai-model-file').click();
  $('#ai-model-file').onchange = e => {
    const [f] = e.target.files, mine = id(), url = f && URL.createObjectURL(f);
    e.target.value = '';
    if (f) busy($('#ai-model-pick'), async () => {
      try {
        const img = await opened(url), own = { url: shrunk(img, 1080) };
        own.numbers = measured(await points(own.url));
        if (id() === mine) { model = own; tell(''); }
      } catch { throw new Error('Không đọc được ảnh mẫu này. Thử ảnh khác hoặc ảnh chụp màn hình.'); } finally { URL.revokeObjectURL(url); }
    });
  };
  /** What is sent: the pictures as they are, or with a model all in one, so that the chat sees them side by side and cannot mix them up. */
  const sent = async () => model ? [drawn(await Promise.all([model, ...frames].map(f => opened(f.url))), ['MẪU', ...frames.map((f, i) => `KHUNG ${i + 1} · ${clock(f.t)}`)], 2000)] : frames.map(f => f.url);
  $('#ai-delog').onclick = () => { set(c => { c.log = { ...c.log, mode: 'on' }; }); done(); tell('Đã bật Delog Rec.709. Chờ hình đổi màu rồi lấy khung hình.'); };
  $('#ai-state').onchange = e => { told = e.target.value; show(); };
  $('#ai-save').onclick = e => busy(e.currentTarget, async () => { const pictures = await sent(); await save(pictures); tell(`Đã lưu ${pictures.length} ảnh vào Ảnh. Giờ bấm Chép prompt.`); });
  $('#ai-copy').onclick = e => busy(e.currentTarget, async () => { const pictures = await sent(); await copy({ pictures }); tell(`Đã chép ${pictures.length} ảnh. Dán vào ô chat trước, rồi quay lại chép prompt.${pictures.length > 1 ? ' Nếu chỉ dán được một ảnh thì dùng Lưu ảnh.' : ''}`); });
  $('#ai-prompt').onclick = e => busy(e.currentTarget, async () => {
    const no = barred() || (!frames.length ? 'Lấy ít nhất một khung hình trước.' : frames.some(old) ? 'Màu đã đổi sau khi lấy khung hình. Bấm Chụp lại để ảnh khớp với thông số trong prompt.' : !model && !wish.value.trim() ? 'Hãy tả màu bạn muốn ở ô đầu tiên, hoặc thêm ảnh mẫu.' : '');
    if (no) return tell(no, true);
    const about = { wish: wish.value, model, color: color(), others: besides(color(), at(time())), frames: frames.map(f => ({ time: clock(f.t), numbers: f.numbers, ...stateAt(f.t) })) }, delog = logged(color());
    const next = turn > 1 && asked?.model === model && asked.delog === delog; // the chat has been told of all the dials there are
    await copy({ text: next ? nextText({ ...about, turn, say: say.value }) : promptText({ ...about, say: say.value }) });
    asked = { model, delog, fresh: true };
    tell(next ? `Đã chép prompt lượt ${turn}. Gửi kèm ảnh vào cuộc trò chuyện cũ, rồi chép JSON nhận được về đây.` : 'Đã chép prompt. Mở ChatGPT hoặc Claude, gửi ảnh kèm prompt này, rồi chép JSON nhận được về đây.');
  });
  answer.oninput = () => { read = false; worn = null; result(); };
  const reveal = () => out.scrollIntoView({ block: 'nearest' });
  $('#ai-check').onclick = () => { answer.blur(); read = true; worn = null; result(); reveal(); };

  /** What the pasted advice would change, or what is wrong with it. */
  function result() {
    out.replaceChildren();
    if (worn) {
      const back = make('button', '', 'Hoàn tác'), on = make('button', 'primary', 'Cho AI xem kết quả');
      on.onclick = () => again(on); on.hidden = !frames.length;
      back.onclick = () => { worn = null; undo(); read = true; show(); };
      return out.append(make('p', 'good', `Đã áp dụng ${worn.count} thông số. Chỉnh tiếp bằng tay ở Điều chỉnh và Pro, hoặc cho AI xem kết quả để chỉnh tiếp.`), on, back);
    }
    if (!read) return;
    const no = barred(), { fatal, changes = [], errors = [], rounded = [], note } = readAdvice(answer.value, color());
    if (no || fatal) return out.append(make('p', 'error', no || fatal));
    const list = (title, lines, className) => { if (!lines.length) return; const ul = make('ul', className); ul.append(...lines.map(l => make('li', '', l))); out.append(make('b', className, title), ul); };
    if (note) out.append(make('p', 'said', note));
    list(`${errors.length} mục không dùng được, sẽ bỏ qua:`, errors, 'error');
    list('Đã làm tròn:', rounded, '');
    if (!changes.length) return out.append(make('p', '', errors.length ? 'Không còn thông số nào để áp dụng.' : 'JSON hợp lệ, nhưng mọi thông số đã đúng như đang có.'));
    const table = make('div', 'turns'), go = make('button', 'primary', `Áp dụng ${changes.length} thông số${errors.length ? ' hợp lệ' : ''}`);
    for (const { dial, from, to } of changes) { const line = make('div'); line.append(make('span', '', (dial.path.startsWith('pro.') ? 'Pro: ' : '') + dial.name), make('output', '', `${shownNumber(from)} → ${shownNumber(to)}`)); table.append(line); }
    go.onclick = () => { set(c => wearAdvice(c, changes)); read = false; worn = { count: changes.length }; done(); worn.look = JSON.stringify(color()); show(); reveal(); };
    out.append(make('b', '', `Sẽ thay đổi ở: ${where()}`), table, go);
  }

  function show() {
    if (owner !== id()) { owner = id(); frames = []; model = null; turn = 1; asked = null; say.value = ''; told = ''; worn = null; read = false; answer.value = ''; tell(''); }
    if (worn?.look && worn.look !== JSON.stringify(color())) worn = null; // changed by hand since then: the last step is another one
    const shot = (url, name, text, drop) => {
      const box = make('div', 'shot'), img = make('img'), off = make('button', '', '×');
      img.src = url; img.alt = name; off.ariaLabel = `Bỏ ${name.toLowerCase()}`;
      off.onclick = () => { drop(); show(); };
      box.append(img, make('small', '', text), off);
      return box;
    };
    $('#ai-frames').replaceChildren(...frames.map(f => shot(f.url, `Khung hình lúc ${clock(f.t)}`, clock(f.t) + (old(f) ? ' · cũ' : ''), () => { frames = frames.filter(x => x !== f); })));
    $('#ai-model').replaceChildren(...model ? [shot(model.url, 'Ảnh mẫu', 'Ảnh mẫu', () => { model = null; })] : []);
    $('#ai-model-pick').textContent = model ? 'Đổi ảnh mẫu' : '+ Ảnh mẫu màu (nếu có)';
    $('#ai-again').hidden = !frames.some(old); $('#ai-next').hidden = turn < 2; $('#ai-turn').textContent = `Lượt ${turn}: nhắn thêm cho AI (không bắt buộc)`;
    const now = stateAt(time()), some = frames.length > 0;
    $('#ai-take').textContent = some ? '+ Khung hình nữa' : 'Lấy khung hình này'; $('#ai-take').disabled = frames.length >= MOST;
    for (const k of ['#ai-save', '#ai-copy', '#ai-prompt']) $(k).disabled = !some;
    $('#ai-state').value = told;
    $('#ai-why').textContent = now ? `${STATES[now.state]}: ${now.why}.` : 'Chỗ này không có hình.';
    $('#ai-delog').hidden = now?.state !== 'log' || at(time()).some(logged) || !!barred();
    result();
  }
  return { show };
}
